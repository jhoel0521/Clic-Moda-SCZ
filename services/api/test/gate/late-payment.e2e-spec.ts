import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

const OTHER_PHONE = '+59170000502';
let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp();
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const confirm = (id: string) => call(app, 'post', `/orders/${id}/confirm-payment`, tokens.atencion);
const one = (variantId: string, units = 1) => [{ variantId, units }];

type OrderRow = Record<string, unknown>;
const orderRow = async (orderId: string): Promise<OrderRow> =>
  (
    await db().query(
      'SELECT status, attempt, expire_reason, attention_reason FROM orders WHERE id = $1',
      [orderId]
    )
  )[0];

const payloadsOf = async (orderId: string, type: string): Promise<Record<string, unknown>[]> =>
  (
    await db().query(
      'SELECT payload FROM domain_events WHERE aggregate_id = $1 AND type = $2 ORDER BY seq',
      [orderId, type]
    )
  ).map((row: { payload: Record<string, unknown> }) => row.payload);

const availableOf = async (variantId: string): Promise<number> =>
  (
    await db().query(
      'SELECT on_hand - reserved AS available FROM stock_levels WHERE variant_id = $1',
      [variantId]
    )
  )[0].available;

// Un pedido vencido con `expireNow` (por TTL) de 1 par, de la clienta con el teléfono dado.
async function expiredOrder(variantId: string, phone?: string): Promise<string> {
  const orderId = await placeTestOrder(app, { lines: one(variantId), phone });
  await bringOrderTo(app, orderId, 'EXPIRED');
  return orderId;
}

async function freePair(): Promise<void> {
  const orderId = await expiredOrder(await stockedVariant(app, 3));

  await confirm(orderId);
  await drainAll(app);

  const reserved = { status: 'RESERVED', attempt: 2, expire_reason: null };
  expect(await orderRow(orderId)).toMatchObject({
    ...reserved,
    attention_reason: 'PAYMENT_TO_CONFIRM',
  });
  const [fresh] = await reservationsOf(app, orderId);
  const status = 'SELECT status FROM stock_reservations WHERE id = $1';
  expect((await db().query(status, [fresh]))[0].status).toBe('FROZEN');
  const reservedEvents = await payloadsOf(orderId, 'order.reserved');
  expect(reservedEvents.filter((event) => event.attempt === 2)).toHaveLength(1);
  const attention = await payloadsOf(orderId, 'order.attention_required');
  expect(attention.filter((event) => event.reason === 'PAYMENT_TO_CONFIRM')).toHaveLength(1);
  await confirm(orderId);
  await drainAll(app);
  expect(await orderRow(orderId)).toMatchObject({ status: 'PAID' });
}

async function notCapped(): Promise<void> {
  const variantId = await stockedVariant(app, 5);
  const lateId = await expiredOrder(variantId);
  const heldId = await placeTestOrder(app, { lines: one(variantId, 2) });
  await bringOrderTo(app, heldId, 'RESERVED');
  const [oldReservation] = await reservationsOf(app, lateId);

  await confirm(lateId);
  await drainAll(app);

  expect(await orderRow(lateId)).toMatchObject({ status: 'RESERVED', attempt: 2 });
  const [fresh] = await reservationsOf(app, lateId);
  const state = 'SELECT status FROM stock_reservations WHERE id = $1';
  expect(fresh).not.toBe(oldReservation);
  expect((await db().query(state, [fresh]))[0].status).toBe('FROZEN');
  const held =
    "SELECT sum(units)::int AS n FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.status = 'RESERVED'";
  expect((await db().query(held))[0].n).toBe(3);
}

// Vence A, vende el último par con B y confirma A tarde; anota el disponible tras cada paso.
async function lateWithoutStock(): Promise<{ orderId: string; steps: number[] }> {
  const variantId = await stockedVariant(app, 1);
  const steps: number[] = [];
  const mark = async (): Promise<number> => steps.push(await availableOf(variantId));
  const orderId = await expiredOrder(variantId);
  await mark();
  const other = await placeTestOrder(app, { lines: one(variantId), phone: OTHER_PHONE });
  await bringOrderTo(app, other, 'PAID');
  await mark();
  await confirm(orderId);
  await mark();
  await drainAll(app);
  await mark();
  return { orderId, steps };
}

async function withoutStock(): Promise<void> {
  const { orderId, steps } = await lateWithoutStock();

  const reason = 'LATE_PAYMENT_NO_STOCK';
  expect(await orderRow(orderId)).toMatchObject({ status: 'EXPIRED', expire_reason: reason });
  expect(await orderRow(orderId)).toMatchObject({ attention_reason: reason });
  const attention = await payloadsOf(orderId, 'order.attention_required');
  expect(attention.filter((event) => event.reason === reason)).toHaveLength(1);
  expect(steps.every((available) => available >= 0)).toBe(true);
  expect(steps.at(-1)).toBe(0);
}

function lateCases(): void {
  it('OL «Late payment with the pair free»: RESERVED en el intento 2 y luego PAID', freePair);
  it('OL «Late payment is not capped»: la clienta queda con 3 pares apartados', notCapped);
  it('OL «Late payment without stock»: EXPIRED con LATE_PAYMENT_NO_STOCK', withoutStock);
}

describe('Puerta: el pago tardío', lateCases);

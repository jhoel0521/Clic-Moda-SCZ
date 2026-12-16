import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  STOCK_COMMAND_PROCESSING,
  type StockCommandProcessingPort,
} from '../../src/inventory/application/ports/inventory.ports.js';
import { SweepDueReservationsUseCase } from '../../src/inventory/application/use-cases/sweep-due-reservations.use-case.js';
import { OrderEventsSubscriber } from '../../src/inventory/infrastructure/events/order-events.subscriber.js';
import { throwsFor } from '../../src/inventory/testing/test-deciders.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { exhaustDeliveries } from '../support/events.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, reconcileAll, stockedVariant } from '../support/work.js';

const INVENTORY_SUBSCRIBER = 'inventory.order-events';
const HOUR = 3_600_000;
let app: INestApplication<App>;
let clock: FakeClock;
let tokens: StaffTokens;
let phoneSequence = 0;

beforeAll(async () => {
  clock = new FakeClock(new Date());
  app = await startApp({
    env: { WEB_ORDER_LIMIT: '1000' },
    overrides: [{ token: CLOCK, useValue: clock }],
  });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const sweep = () => app.get(SweepDueReservationsUseCase).execute();
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;
const confirmHttp = (id: string) =>
  call(app, 'post', `/orders/${id}/confirm-payment`, tokens.atencion);
const confirmNow = (orderId: string) =>
  app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy: randomUUID(), maxWaitMs: 0 });

const orderRow = async (orderId: string) =>
  (await db().query('SELECT status, attention_reason FROM orders WHERE id = $1', [orderId]))[0];

const levelOf = async (variantId: string) =>
  (
    await db().query('SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1', [
      variantId,
    ])
  )[0];

const reservationStatus = async (reservationId: string): Promise<string> =>
  (await db().query('SELECT status FROM stock_reservations WHERE id = $1', [reservationId]))[0]
    .status;

async function inAttention(orderId: string): Promise<boolean> {
  const res = await call(app, 'get', '/orders?group=attention', tokens.atencion).expect(200);
  return res.body.items.some((item: { id: string }) => item.id === orderId);
}

// Un pedido RESERVED de un par con el pago confirmado por la API: su reserva queda FROZEN y su evento
// `order.payment_confirmed` queda publicado, sin entregar.
async function confirmedOrder(variantId: string): Promise<string> {
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, orderId, 'RESERVED');
  await confirmHttp(orderId);
  return orderId;
}

async function lostEvent(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, orderId, 'RESERVED');
  const subscriber = app.get(OrderEventsSubscriber);
  const spy = vi.spyOn(subscriber, 'handle').mockRejectedValue(new Error('falla de prueba'));
  await confirmHttp(orderId);
  await exhaustDeliveries(app, INVENTORY_SUBSCRIBER);
  clock.advance(121_000);
  await reconcileAll(app);

  expect(await orderRow(orderId)).toMatchObject({
    ...{ status: 'CONFIRMING', attention_reason: 'SALE_NOT_APPLIED' },
  });
  expect(await inAttention(orderId)).toBe(true);
  expect((await levelOf(variantId)).reserved).toBe(1);
  spy.mockRestore();
  const review = await call(app, 'get', '/inventory/event-deliveries', tokens.gerente).expect(200);
  const stuck = review.body.find((d: { eventType: string }) => d.eventType.includes('payment'));
  await call(app, 'post', `/inventory/event-deliveries/${stuck.id}/retry`, tokens.gerente).expect(
    204
  );
  await drainAll(app);

  expect((await orderRow(orderId)).status).toBe('PAID');
  expect(await levelOf(variantId)).toEqual({ on_hand: 2, reserved: 0 });
}

async function exhaustSell(variantId: string): Promise<void> {
  const processing = app.get<StockCommandProcessingPort>(STOCK_COMMAND_PROCESSING);
  for (let round = 1; round <= 100; round++) {
    clock.advance(HOUR);
    if ((await processing.processNext(throwsFor(variantId), clock.now())) === null) return;
  }
  throw new Error('exhaustSell no terminó');
}

async function exhaustedThenCancelled(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await confirmedOrder(variantId);
  const [reservationId] = await reservationsOf(app, orderId);
  while (await app.get(EventDispatcher).dispatchOnce(clock.now())) continue;
  await exhaustSell(variantId);
  await reconcileAll(app);

  expect(await orderRow(orderId)).toMatchObject({ attention_reason: 'SALE_NOT_APPLIED' });
  expect(await inAttention(orderId)).toBe(true);
  expect(await reservationStatus(reservationId!)).toBe('FROZEN');
  expect((await levelOf(variantId)).reserved).toBe(1);
  await call(app, 'post', `/orders/${orderId}/cancel`, tokens.atencion).expect(200);
  await drainAll(app);

  expect(await reservationStatus(reservationId!)).toBe('RELEASED');
  expect(await levelOf(variantId)).toEqual({ on_hand: 3, reserved: 0 });
  expect(await orderRow(orderId)).toMatchObject({
    ...{ status: 'CANCELLED', attention_reason: 'CANCELLED_WITH_PAYMENT' },
  });
}

function holdCases(): void {
  it(
    'un evento perdido y su reintento por la API terminan en PAID con una sola venta',
    lostEvent,
    60_000
  );
  it(
    'con los reintentos agotados la persona cancela y el par vuelve',
    exhaustedThenCancelled,
    60_000
  );
}

describe('Puerta: un pedido con el pago anotado no devuelve su par', holdCases);

// Una variante con SKU conocido y `onHand` unidades; devuelve su SKU y su id.
async function stockedSku(onHand: number): Promise<{ sku: string; variantId: string }> {
  const sku = `WEB-${randomUUID().slice(0, 8).toUpperCase()}`;
  const variantId = (await insertVariant(db(), { sku, productName: `Producto ${sku}` })).value;
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)', [
    variantId,
    onHand,
  ]);
  return { sku, variantId };
}

const postWeb = (sku: string) =>
  request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', newKey())
    .send({
      customer: { phone: newPhone(), name: 'Ana' },
      deliveryMode: 'PICKUP',
      lines: [{ sku, units: 1 }],
    });

const count = async (sql: string, params: unknown[] = []): Promise<number> =>
  (await db().query(`SELECT count(*)::int AS n ${sql}`, params))[0].n;

async function twentyAtOnce(): Promise<void> {
  const { sku, variantId } = await stockedSku(20);

  const responses = await Promise.all(Array.from({ length: 20 }, () => postWeb(sku)));
  await drainAll(app);
  const ids: { id: string }[] = await db().query('SELECT id FROM orders');
  await Promise.all(ids.map((row) => confirmNow(row.id)));
  clock.advance(7 * 24 * HOUR);
  await sweep();
  await drainAll(app);

  expect(responses.map((res) => res.status)).toEqual(Array(20).fill(202));
  expect(await count("FROM orders WHERE status = 'PAID'")).toBe(20);
  expect(await count("FROM stock_reservations WHERE status = 'SOLD'")).toBe(20);
  expect(await count("FROM stock_movements WHERE type_code = 'SALE'")).toBe(20);
  expect(await levelOf(variantId)).toEqual({ on_hand: 0, reserved: 0 });
}

async function crashAfterClaiming(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, orderId, 'RESERVED');
  await db().query(
    'UPDATE orders SET payment_claimed_at = $2, payment_claimed_by = $3 WHERE id = $1',
    [orderId, clock.now(), randomUUID()]
  );
  const [reservationId] = await reservationsOf(app, orderId);
  expect(await reservationStatus(reservationId!)).toBe('ACTIVE');

  await reconcileAll(app);
  clock.advance(2 * HOUR);
  await sweep();
  await reconcileAll(app);

  expect(await reservationStatus(reservationId!)).toBe('FROZEN');
  expect((await orderRow(orderId)).status).toBe('RESERVED');
  expect((await levelOf(variantId)).reserved).toBe(1);
}

describe('Puerta: pedidos concurrentes y caída tras anotar el pago', () => {
  it(
    '20 pedidos web a la vez, con el pago confirmado, terminan PAID con 20 ventas',
    twentyAtOnce,
    120_000
  );
  it(
    'un pedido con el pago anotado y su reserva ACTIVE la deja FROZEN la conciliación',
    crashAfterClaiming,
    60_000
  );
});

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import { ReadCartUseCase } from '../../src/orders/application/use-cases/read-cart.use-case.js';
import { PairLimitExceededError } from '../../src/orders/domain/errors/order.errors.js';
import type { OrderSource } from '../../src/orders/domain/value-objects/order-values.js';
import { resetCatalog, startApp } from '../support/http.js';
import { issueCode, unit, type LineBody } from '../support/orders-api.js';
import { bringOrderTo, placeTestOrder, type ReachableStatus } from '../support/orders.js';
import { resetDatabase } from '../support/identity.js';
import { drainAll, stockedVariant } from '../support/work.js';

const PHONE = '+59170000301';
let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp();
  await resetDatabase(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const count = async (sql: string, params: unknown[] = []): Promise<number> =>
  (await db().query(`SELECT count(*)::int AS n ${sql}`, params))[0].n;

interface Attempt {
  lines?: LineBody[];
  phone?: string;
  cartCode?: string;
  source?: OrderSource;
}

// Llama al caso de uso con origen AGENT (por defecto) y una clave nueva; devuelve el resultado.
function attempt(input: Attempt) {
  const { lines = null, phone = PHONE, cartCode = null, source = 'AGENT' } = input;
  return app.get(PlaceOrderUseCase).execute({
    source,
    customer: { phone, name: null },
    cartCode,
    lines,
    deliveryMode: 'PICKUP',
    ref: null,
    recipientName: null,
    createdBy: null,
    idempotencyKey: `clave-${randomUUID()}`,
  });
}

// Siembra una variante con stock y una línea de `units` pares sobre ella.
async function lineOf(units: number, onHand = 5): Promise<LineBody> {
  return unit(await stockedVariant(app, onHand), units);
}

async function placeClosed(status: ReachableStatus): Promise<void> {
  const orderId = await placeTestOrder(app, { lines: [await lineOf(2)], phone: PHONE });
  await bringOrderTo(app, orderId, status);
}

async function thirdSimultaneous(): Promise<void> {
  const lines = [await lineOf(1)];

  const results = await Promise.allSettled([1, 2, 3].map(() => attempt({ lines })));
  await drainAll(app);

  const failed = results.filter((result) => result.status === 'rejected');
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(2);
  expect(failed).toHaveLength(1);
  expect((failed[0] as PromiseRejectedResult).reason).toBeInstanceOf(PairLimitExceededError);
  expect(await count('FROM orders')).toBe(2);
  expect(await count("FROM stock_commands WHERE type = 'RESERVE'")).toBe(2);
  expect(await count('FROM stock_reservations')).toBe(2);
}

async function overTheLimitAlone(): Promise<void> {
  const lines = [await lineOf(3)];

  await expect(attempt({ lines })).rejects.toBeInstanceOf(PairLimitExceededError);

  expect(await count('FROM orders')).toBe(0);
  expect(await count('FROM stock_commands')).toBe(0);
}

async function staffCounts(): Promise<void> {
  const orderId = await placeTestOrder(app, { lines: [await lineOf(2)], phone: PHONE });
  await bringOrderTo(app, orderId, 'RESERVED');

  const refused = attempt({ lines: [await lineOf(1)] });

  await expect(refused).rejects.toBeInstanceOf(PairLimitExceededError);
}

async function closedDoNotCount(): Promise<void> {
  for (const status of ['PAID', 'EXPIRED', 'CANCELLED'] as const) await placeClosed(status);

  const { order } = await attempt({ lines: [await lineOf(2)] });

  await drainAll(app);
  const statuses = await db().query('SELECT status FROM orders ORDER BY number');
  expect(statuses.map((row: { status: string }) => row.status)).toEqual(
    ['PAID', 'EXPIRED', 'CANCELLED'].concat('RESERVED')
  );
  expect(order.status).toBe('RESERVING');
}

function limitCases(): void {
  it(
    'OL «Third simultaneous pair from the same phone»: 2 se crean y 1 se rechaza',
    thirdSimultaneous
  );
  it('OL «Cart over the limit by itself»: 3 pares AGENT no crean nada', overTheLimitAlone);
  it(
    'OL «Staff orders count for the cap»: un STAFF RESERVED de 2 pares llena el tope',
    staffCounts
  );
  it('OL «Closed orders do not count»: PAID, EXPIRED y CANCELLED no cuentan', closedDoNotCount);
}

describe('Puerta: el tope de pares por teléfono', limitCases);

async function codeStaysValid(): Promise<void> {
  const code = await issueCode(app, [await lineOf(3)]);

  await expect(attempt({ cartCode: code })).rejects.toBeInstanceOf(PairLimitExceededError);

  expect((await app.get(ReadCartUseCase).execute(code)).status).toBe('VALID');
}

async function customerKept(): Promise<void> {
  const phone = '+59170000302';

  const refused = attempt({ phone, lines: [await lineOf(3)] });
  await expect(refused).rejects.toBeInstanceOf(PairLimitExceededError);

  expect(await count('FROM orders')).toBe(0);
  expect(await count('FROM customers WHERE phone = $1', [phone])).toBe(1);
}

async function oneSoldOut(): Promise<void> {
  const lines = [await lineOf(1), await lineOf(1, 0), await lineOf(1)];

  const { order } = await attempt({ lines, source: 'STAFF' });
  await drainAll(app);

  const sql = 'FROM orders WHERE id = $1 AND status = $2 AND reject_reason = $3';
  expect(await count(sql, [order.id, 'REJECTED', 'INSUFFICIENT_STOCK'])).toBe(1);
  expect(await count('FROM stock_levels WHERE reserved <> 0')).toBe(0);
  expect(await count("FROM stock_reservations WHERE status IN ('ACTIVE','FROZEN')")).toBe(0);
}

async function allWithStock(): Promise<void> {
  const lines = [await lineOf(1), await lineOf(1), await lineOf(1)];

  const { order } = await attempt({ lines, source: 'STAFF' });
  await drainAll(app);

  expect(await count("FROM orders WHERE id = $1 AND status = 'RESERVED'", [order.id])).toBe(1);
  expect(await count("FROM stock_reservations WHERE status = 'ACTIVE'")).toBe(3);
}

function wholeCartCases(): void {
  it('CC «Order refused by the pair limit»: el código sigue vigente', codeStaysValid);
  it('OL «Customer kept when the order is refused by the cap»: la clienta queda', customerKept);
  it('OL «Multi-variant cart with one sold out»: REJECTED y nada reservado', oneSoldOut);
  it('OL «Multi-variant cart with stock»: RESERVED con 3 reservas ACTIVE', allWithStock);
}

describe('Puerta: el carrito se aparta entero o no se aparta', wholeCartCases);

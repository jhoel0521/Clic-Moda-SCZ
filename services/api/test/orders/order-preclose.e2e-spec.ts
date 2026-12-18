import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CancelOrderUseCase } from '../../src/orders/application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { delayDeliveries, releaseDeliveries } from '../support/events.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, expireNow, stockedVariant } from '../support/work.js';

const SUBSCRIBER = 'inventory.order-events';
const clock = new FakeClock(new Date());
let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const one = (variantId: string) => [{ variantId, units: 1 }];

type ReservationRow = { status: string; units: number; holder_ref: string | null };
const reservationRow = async (id: string): Promise<ReservationRow> =>
  (
    await db().query('SELECT status, units, holder_ref FROM stock_reservations WHERE id = $1', [id])
  )[0];

type CommandRow = { type: string; status: string; reject_reason: string | null };
const commandsOf = (reservationId: string): Promise<CommandRow[]> =>
  db().query(
    'SELECT type, status, reject_reason FROM stock_commands WHERE reservation_id = $1 ORDER BY seq',
    [reservationId]
  );

const eventsOf = async (reservationId: string): Promise<number> =>
  (await db().query('SELECT 1 FROM domain_events WHERE aggregate_id = $1', [reservationId])).length;

const reservedOf = async (variantId: string): Promise<number> =>
  (await db().query('SELECT reserved FROM stock_levels WHERE variant_id = $1', [variantId]))[0]
    .reserved;

const PRECLOSED = { status: 'RELEASED', units: 0, holder_ref: null };
const RELEASE_APPLIED = { type: 'RELEASE', status: 'APPLIED', reject_reason: null };
const RESERVE_NOT_APPLICABLE = {
  type: 'RESERVE',
  status: 'REJECTED',
  reject_reason: 'NOT_APPLICABLE',
};

function precloseCases(): void {
  it('SR «Release that arrives before its reservation», provocado con entregas fuera de orden', async () => {
    const variantId = await stockedVariant(app, 3);
    const orderId = await placeTestOrder(app, { lines: one(variantId) });
    const [reservationId] = await reservationsOf(app, orderId);
    await delayDeliveries(app, SUBSCRIBER, 3_600_000);
    await app.get(CancelOrderUseCase).execute({ orderId, by: randomUUID() });
    await drainAll(app);

    expect(await reservationRow(reservationId!)).toEqual(PRECLOSED);
    expect(await commandsOf(reservationId!)).toEqual([RELEASE_APPLIED]);
    expect(await eventsOf(reservationId!)).toBe(0);

    await releaseDeliveries(app, SUBSCRIBER, clock.now());
    await drainAll(app);

    expect(await commandsOf(reservationId!)).toEqual([RELEASE_APPLIED, RESERVE_NOT_APPLICABLE]);
    expect(await reservationRow(reservationId!)).toEqual(PRECLOSED);
    expect(await reservedOf(variantId)).toBe(0);
  }, 30_000);
}

type ReasonRow = { type: string; reason: string; operator: string };
const reasonsOf = (reservationId: string): Promise<ReasonRow[]> =>
  db().query(
    'SELECT type, reason, operator FROM stock_commands WHERE reservation_id = $1 ORDER BY seq',
    [reservationId]
  );

const numberOf = async (orderId: string): Promise<number> =>
  (await db().query('SELECT number FROM orders WHERE id = $1', [orderId]))[0].number;

// Un pedido creado y pagado por quien confirma `confirmedBy`; devuelve su id y su reserva.
async function paidOrder(confirmedBy: string): Promise<[string, string]> {
  const orderId = await placeTestOrder(app, { lines: one(await stockedVariant(app, 3)) });
  await bringOrderTo(app, orderId, 'RESERVED');
  await app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy, maxWaitMs: 0 });
  await drainAll(app);
  return [orderId, (await reservationsOf(app, orderId))[0]!];
}

function reasonsCases(): void {
  it('SR «Reasons and operators of a full cycle»', async () => {
    const confirmedBy = randomUUID();
    const [paid, sold] = await paidOrder(confirmedBy);
    const cancelled = await placeTestOrder(app, { lines: one(await stockedVariant(app, 3)) });
    await bringOrderTo(app, cancelled, 'RESERVED');
    await bringOrderTo(app, cancelled, 'CANCELLED');
    await drainAll(app);
    const expired = await placeTestOrder(app, { lines: one(await stockedVariant(app, 3)) });
    await drainAll(app);
    const [expiredId] = await reservationsOf(app, expired);
    await expireNow(app, [expiredId!]);

    const reserve = { type: 'RESERVE', reason: 'Reserva', operator: 'system:orders' };
    const sale = {
      type: 'SELL',
      reason: `Venta pedido ${await numberOf(paid)}`,
      operator: confirmedBy,
    };
    expect(await reasonsOf(sold)).toEqual([reserve, sale]);
    const release = { type: 'RELEASE', reason: 'Liberación de reserva', operator: 'system:orders' };
    expect(await reasonsOf((await reservationsOf(app, cancelled))[0]!)).toEqual([reserve, release]);
    const expire = { type: 'EXPIRE', reason: 'Vencimiento de reserva', operator: 'system:sweeper' };
    expect(await reasonsOf(expiredId!)).toEqual([reserve, expire]);
  }, 30_000);
}

describe('Pedido: cierre previo, entregas fuera de orden y motivos del ciclo', () => {
  describe('cierre previo', precloseCases);
  describe('motivos y operadores', reasonsCases);
});

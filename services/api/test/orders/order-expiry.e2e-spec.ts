import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import { SweepDueReservationsUseCase } from '../../src/inventory/application/use-cases/sweep-due-reservations.use-case.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { delayDeliveries, releaseDeliveries } from '../support/events.js';
import { insertReservation } from '../inventory/inventory-sql.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, expireNow, reconcileAll, stockedVariant } from '../support/work.js';

const INVENTORY_SUBSCRIBER = 'inventory.order-events';
const HOUR = 3_600_000;
let app: INestApplication<App>;
let clock: FakeClock;

beforeAll(async () => {
  clock = new FakeClock(new Date());
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const sweep = () => app.get(SweepDueReservationsUseCase).execute();
const confirm = (orderId: string) =>
  app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy: randomUUID(), maxWaitMs: 0 });

async function deliverOnly(): Promise<void> {
  while (await app.get(EventDispatcher).dispatchOnce(clock.now())) continue;
}

type OrderRow = {
  status: string;
  attempt: number;
  expire_reason: string | null;
  attention_reason: string | null;
};
const orderRow = async (orderId: string): Promise<OrderRow> =>
  (
    await db().query(
      'SELECT status, attempt, expire_reason, attention_reason FROM orders WHERE id = $1',
      [orderId]
    )
  )[0];

type ReservationRow = { status: string; expires_at: Date };
const reservationRow = async (id: string): Promise<ReservationRow> =>
  (await db().query('SELECT status, expires_at FROM stock_reservations WHERE id = $1', [id]))[0];

const payloadsOf = async (orderId: string, type: string): Promise<Record<string, unknown>[]> =>
  (
    await db().query(
      'SELECT payload FROM domain_events WHERE aggregate_id = $1 AND type = $2 ORDER BY seq',
      [orderId, type]
    )
  ).map((row: { payload: Record<string, unknown> }) => row.payload);

async function twoLineOrder(): Promise<string> {
  const [a, b] = [await stockedVariant(app, 3), await stockedVariant(app, 3)];
  return placeTestOrder(app, { lines: [a, b].map((variantId) => ({ variantId, units: 1 })) });
}

const toDue = async (reservationId: string): Promise<void> => {
  const { expires_at } = await reservationRow(reservationId);
  clock.advance(expires_at.getTime() - clock.now().getTime());
};

function expiresCases(): void {
  it('OL «Reservation expires»: EXPIRED con TTL y la reserva de la línea 2 RELEASED', async () => {
    const orderId = await twoLineOrder();
    await deliverOnly();
    await app.get(ProcessNextStockCommandUseCase).execute();
    clock.advance(60_000);
    await drainAll(app);
    expect((await orderRow(orderId)).status).toBe('RESERVED');
    const [first, second] = await reservationsOf(app, orderId);

    await toDue(first!);
    await sweep();
    await drainAll(app);

    expect(await orderRow(orderId)).toMatchObject({ status: 'EXPIRED', expire_reason: 'TTL' });
    expect((await payloadsOf(orderId, 'order.expired'))[0]).toMatchObject({ reason: 'TTL' });
    expect((await reservationRow(first!)).status).toBe('EXPIRED');
    expect((await reservationRow(second!)).status).toBe('RELEASED');
  }, 10_000);
}

function keepsReasonCases(): void {
  it('OL «Expired order keeps its reason and releases»', async () => {
    const orderId = await twoLineOrder();
    await bringOrderTo(app, orderId, 'RESERVED');
    const [first, second] = await reservationsOf(app, orderId);

    await expireNow(app, [first!]);
    await drainAll(app);

    expect(await orderRow(orderId)).toMatchObject({ status: 'EXPIRED', expire_reason: 'TTL' });
    expect((await reservationRow(second!)).status).toBe('RELEASED');
  }, 10_000);
}

// Un pedido RESERVED con PAYMENT_TO_CONFIRM tras un pago tardío.
async function reservedAfterLatePayment(): Promise<string> {
  const orderId = await placeTestOrder(app, {
    lines: [{ variantId: await stockedVariant(app, 3), units: 1 }],
  });
  await bringOrderTo(app, orderId, 'EXPIRED');
  await confirm(orderId);
  await drainAll(app);
  const reserved = { status: 'RESERVED', attempt: 2, attention_reason: 'PAYMENT_TO_CONFIRM' };
  expect(await orderRow(orderId)).toMatchObject(reserved);
  return orderId;
}

const reservedLevel = async (variantId: string): Promise<number> =>
  (await db().query('SELECT reserved FROM stock_levels WHERE variant_id = $1', [variantId]))[0]
    .reserved;

function claimedCases(): void {
  it('OL «Reservation of a paid order»: congelada, no vence ni con el barrido ni con el tiempo', async () => {
    const orderId = await reservedAfterLatePayment();
    const [current] = await reservationsOf(app, orderId);
    const expired = (await payloadsOf(orderId, 'order.expired')).length;

    await toDue(current!);
    clock.advance(7 * 24 * HOUR);
    await sweep();
    await drainAll(app);

    expect((await reservationRow(current!)).status).toBe('FROZEN');
    const reserved = { status: 'RESERVED', attention_reason: 'PAYMENT_TO_CONFIRM' };
    expect(await orderRow(orderId)).toMatchObject(reserved);
    expect(await payloadsOf(orderId, 'order.expired')).toHaveLength(expired);
  }, 10_000);
}

// Anota el pago de un pedido RESERVED con SQL, como queda si el proceso cae entre anotarlo y congelar.
const claimWithSql = (orderId: string): Promise<unknown> =>
  db().query('UPDATE orders SET payment_claimed_at = $2, payment_claimed_by = $3 WHERE id = $1', [
    orderId,
    clock.now(),
    randomUUID(),
  ]);

function heldCasesA(): void {
  it('OL «Late payment with the pair free is held»: a las 2 horas sigue RESERVED y FROZEN, y al confirmar termina PAID', async () => {
    const orderId = await reservedAfterLatePayment();
    clock.advance(2 * HOUR);
    await sweep();
    await processOnly();
    await reconcileAll(app);

    const [current] = await reservationsOf(app, orderId);
    expect((await reservationRow(current!)).status).toBe('FROZEN');
    expect(await orderRow(orderId)).toMatchObject({
      ...{ status: 'RESERVED', expire_reason: null },
      attention_reason: 'PAYMENT_TO_CONFIRM',
    });
    await confirm(orderId);
    await drainAll(app);
    expect((await orderRow(orderId)).status).toBe('PAID');
  }, 10_000);
}

function heldCasesB(): void {
  it('OL «Crash after claiming is held by the reconciliation»: la reserva ACTIVE queda FROZEN y no vence', async () => {
    const orderId = await placeTestOrder(app, {
      lines: [{ variantId: await stockedVariant(app, 3), units: 1 }],
    });
    await bringOrderTo(app, orderId, 'RESERVED');
    await claimWithSql(orderId);
    const [reservationId] = await reservationsOf(app, orderId);
    expect((await reservationRow(reservationId!)).status).toBe('ACTIVE');

    await reconcileAll(app);
    clock.advance(2 * HOUR);
    await sweep();
    await reconcileAll(app);

    expect((await reservationRow(reservationId!)).status).toBe('FROZEN');
    expect((await orderRow(orderId)).status).toBe('RESERVED');
  }, 10_000);
}

function heldCasesC(): void {
  it('OL «A reservation that expired before being held»: EXPIRED con TTL y EXPIRED_WITH_PAYMENT', async () => {
    const orderId = await placeTestOrder(app, {
      lines: [{ variantId: await stockedVariant(app, 3), units: 1 }],
    });
    await bringOrderTo(app, orderId, 'RESERVED');
    await claimWithSql(orderId);

    await expireNow(app, await reservationsOf(app, orderId));
    await reconcileAll(app);

    expect(await orderRow(orderId)).toMatchObject({
      ...{ status: 'EXPIRED', expire_reason: 'TTL' },
      attention_reason: 'EXPIRED_WITH_PAYMENT',
    });
  }, 10_000);
}

function heldCases(): void {
  heldCasesA();
  heldCasesB();
  heldCasesC();
}

// Un pedido CONFIRMING cuyo SELL nunca llega a la cola: pasado el plazo, una pasada de conciliación
// lo deja CONFIRMING con SALE_NOT_APPLIED y su reserva sigue FROZEN, sin vencer.
async function saleNotApplied(delay = HOUR): Promise<{ orderId: string; variantId: string }> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, orderId, 'CONFIRMING');
  await delayDeliveries(app, INVENTORY_SUBSCRIBER, delay);
  clock.advance(901_000);
  await sweep();
  await reconcileAll(app);
  return { orderId, variantId };
}

// Lo que la ruta ya no alcanza: el pedido EXPIRED que dejaba la venta no aplicada.
async function expiredByNotApplied(): Promise<string> {
  const orderId = await placeTestOrder(app, {
    lines: [{ variantId: await stockedVariant(app, 3), units: 1 }],
  });
  await bringOrderTo(app, orderId, 'EXPIRED');
  await db().query(
    `UPDATE orders SET expire_reason = 'SALE_NOT_APPLIED', attention_reason = 'SALE_NOT_APPLIED'
     WHERE id = $1`,
    [orderId]
  );
  return orderId;
}

function saleCasesA(): void {
  it('OL «Sale not applied»: CONFIRMING con SALE_NOT_APPLIED, reserva FROZEN y un solo aviso', async () => {
    const { orderId, variantId } = await saleNotApplied();
    await reconcileAll(app);

    expect(await orderRow(orderId)).toMatchObject({
      ...{ status: 'CONFIRMING', expire_reason: null },
      attention_reason: 'SALE_NOT_APPLIED',
    });
    const [reservationId] = await reservationsOf(app, orderId);
    expect((await reservationRow(reservationId!)).status).toBe('FROZEN');
    expect(await reservedLevel(variantId)).toBe(1);
    const attentions = await payloadsOf(orderId, 'order.attention_required');
    expect(attentions.map((payload) => payload.reason)).toEqual(['SALE_NOT_APPLIED']);
  }, 10_000);
}

function saleCasesB(): void {
  it('OL «Sale never requested»: pasan 7 días y la reserva sigue FROZEN, sin vencer', async () => {
    const { orderId, variantId } = await saleNotApplied(30 * 24 * HOUR);
    clock.advance(7 * 24 * HOUR);
    await sweep();
    await reconcileAll(app);

    expect((await orderRow(orderId)).status).toBe('CONFIRMING');
    const [reservationId] = await reservationsOf(app, orderId);
    expect((await reservationRow(reservationId!)).status).toBe('FROZEN');
    expect(await reservedLevel(variantId)).toBe(1);
  }, 10_000);
}

function saleCasesC(): void {
  it('OL «Reason cleared by a new attempt»: RESERVING sin motivo de atención ni expireReason', async () => {
    const orderId = await expiredByNotApplied();
    expect((await orderRow(orderId)).attention_reason).toBe('SALE_NOT_APPLIED');

    await confirm(orderId);

    expect(await orderRow(orderId)).toMatchObject({
      ...{ status: 'RESERVING', attempt: 2 },
      ...{ expire_reason: null, attention_reason: null },
    });
  }, 10_000);
}

function saleCases(): void {
  saleCasesA();
  saleCasesB();
  saleCasesC();
}

function frozenCases(): void {
  it('OL «Reserved order whose reservation cannot be frozen»: pago tardío con una reserva nueva', async () => {
    const orderId = await placeTestOrder(app, {
      lines: [{ variantId: await stockedVariant(app, 3), units: 1 }],
    });
    await bringOrderTo(app, orderId, 'RESERVED');
    const [old] = await reservationsOf(app, orderId);
    await toDue(old!);

    await confirm(orderId);
    await drainAll(app);

    const reserved = { status: 'RESERVED', attempt: 2, attention_reason: 'PAYMENT_TO_CONFIRM' };
    expect(await orderRow(orderId)).toMatchObject(reserved);
    const [current] = await reservationsOf(app, orderId);
    expect(current).not.toBe(old);
    expect((await reservationRow(current!)).status).toBe('FROZEN');
  }, 10_000);
}

type CommandRow = { type: string; reservation_id: string; status: string };
const commandsOf = (variantId: string): Promise<CommandRow[]> =>
  db().query(
    'SELECT type, reservation_id, status FROM stock_commands WHERE variant_id = $1 ORDER BY seq',
    [variantId]
  );

function ownReservationCases(): void {
  it('OL «Own reservation does not block the late payment» y SR «Release before reserve in a late payment»', async () => {
    const variantId = await stockedVariant(app, 1);
    const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
    await bringOrderTo(app, orderId, 'RESERVED');
    const [old] = await reservationsOf(app, orderId);
    await toDue(old!);

    await confirm(orderId);
    await drainAll(app);

    const [current] = await reservationsOf(app, orderId);
    expect(await commandsOf(variantId)).toEqual([
      { type: 'RESERVE', reservation_id: old, status: 'APPLIED' },
      { type: 'RELEASE', reservation_id: old, status: 'APPLIED' },
      { type: 'RESERVE', reservation_id: current, status: 'APPLIED' },
    ]);
    expect((await reservationRow(current!)).status).toBe('FROZEN');
    const reserved = { status: 'RESERVED', attention_reason: 'PAYMENT_TO_CONFIRM' };
    expect(await orderRow(orderId)).toMatchObject(reserved);
  }, 10_000);
}

const processOnly = async (): Promise<void> => {
  while (await app.get(ProcessNextStockCommandUseCase).execute()) continue;
};

// Un pedido EXPIRED de 2 líneas: la línea 1 vendida y la reserva de la línea 2 vencida. Una FROZEN ya
// no vence, así que la reserva de la línea 2 se cierra con SQL (y sus unidades vuelven al stock) con
// los SELL retenidos; después llegan los SELL, el de la línea 1 se aplica y el de la línea 2 ya no. El
// pedido, que queda CONFIRMING con SALE_NOT_APPLIED, se pasa a EXPIRED con SQL: es lo que dejaba antes.
async function soldAndExpired(a: string, b: string): Promise<string> {
  const orderId = await placeTestOrder(app, {
    lines: [a, b].map((variantId) => ({ variantId, units: 1 })),
  });
  await bringOrderTo(app, orderId, 'CONFIRMING');
  await delayDeliveries(app, INVENTORY_SUBSCRIBER, HOUR);
  const [, second] = await reservationsOf(app, orderId);
  const close = "SET status = 'EXPIRED', frozen_until = NULL, resolved_at = now() WHERE id = $1";
  await db().query(`UPDATE stock_reservations ${close}`, [second]);
  await db().query('UPDATE stock_levels SET reserved = reserved - 1 WHERE variant_id = $1', [b]);
  await releaseDeliveries(app, INVENTORY_SUBSCRIBER, clock.now());
  await deliverOnly();
  await processOnly();
  await deliverOnly();
  await reconcileAll(app);
  await db().query(
    `UPDATE orders SET status = 'EXPIRED', expire_reason = 'SALE_NOT_APPLIED' WHERE id = $1`,
    [orderId]
  );
  return orderId;
}

const lineStatuses = async (orderId: string): Promise<string[]> =>
  (
    await db().query(
      'SELECT reservation_status AS status FROM order_lines WHERE order_id = $1 ORDER BY line_no',
      [orderId]
    )
  ).map((row: { status: string }) => row.status);

// Una reserva ACTIVE de la línea 2 que no es la vigente, como la de un intento anterior cuya
// liberación agotó sus reintentos; `reserved` sube con ella.
async function seedPreviousActive(orderId: string, variantId: string): Promise<string> {
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of(orderId) },
    ...{ lineNo: 2, variantId: VariantId.of(variantId), units: 1 },
  };
  await insertReservation(db(), StockReservation.activate(input, clock.now(), 1800));
  await db().query('UPDATE stock_levels SET reserved = reserved + 1 WHERE variant_id = $1', [
    variantId,
  ]);
  return input.id.value;
}

function newAttemptCases(): void {
  it('OL «Release of a new attempt»: lines solo con la línea 2 y release solo con la reserva ACTIVE', async () => {
    const [a, b] = [await stockedVariant(app, 3), await stockedVariant(app, 3)];
    const orderId = await soldAndExpired(a, b);
    const [, expiredLine2] = await reservationsOf(app, orderId);
    expect(await orderRow(orderId)).toMatchObject({ status: 'EXPIRED', attempt: 1 });
    expect(await lineStatuses(orderId)).toEqual(['SOLD', 'EXPIRED']);
    expect((await reservationRow(expiredLine2!)).status).toBe('EXPIRED');
    const previous = await seedPreviousActive(orderId, b);

    await confirm(orderId);

    const [, newLine2] = await reservationsOf(app, orderId);
    const placed = (await payloadsOf(orderId, 'order.placed')).at(-1);
    expect(placed).toMatchObject({ attempt: 2 });
    expect(placed!.lines).toEqual([{ reservationId: newLine2, lineNo: 2, variantId: b, units: 1 }]);
    expect(placed!.release).toEqual([{ reservationId: previous, variantId: b, units: 1 }]);
  }, 10_000);
}

describe('Pedido: vencimientos y pago tardío con el reloj inyectado', () => {
  describe('vencimientos', expiresCases);
  describe('motivo y liberación', keepsReasonCases);
  describe('vencimiento con el pago anotado', claimedCases);
  describe('reservas retenidas', heldCases);
  describe('venta no aplicada', saleCases);
  describe('congelamiento imposible', frozenCases);
  describe('la reserva propia no bloquea', ownReservationCases);
  describe('intento nuevo', newAttemptCases);
});

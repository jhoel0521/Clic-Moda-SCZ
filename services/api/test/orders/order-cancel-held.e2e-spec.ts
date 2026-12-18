import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  STOCK_COMMAND_PROCESSING,
  type StockCommandProcessingPort,
} from '../../src/inventory/application/ports/inventory.ports.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import { OrderEventsSubscriber } from '../../src/inventory/infrastructure/events/order-events.subscriber.js';
import { throwsFor } from '../../src/inventory/testing/test-deciders.js';
import { CancelOrderUseCase } from '../../src/orders/application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { ReconcileOpenOrdersUseCase } from '../../src/orders/application/use-cases/reconcile-open-orders.use-case.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { insertReservation } from '../inventory/inventory-sql.js';
import { delayDeliveries, failingSubscriber, releaseDeliveries } from '../support/events.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, reconcileAll, stockedVariant } from '../support/work.js';

const INVENTORY_SUBSCRIBER = 'inventory.order-events';
const HOUR = 3_600_000;
const MONTH = 30 * 24 * HOUR;
let app: INestApplication<App>;
let clock: FakeClock;
let tokens: StaffTokens;

const db = (): DataSource => app.get(DataSource);
const reconcileOpen = () => app.get(ReconcileOpenOrdersUseCase).execute(null);
const cancel = (id: string) => call(app, 'post', `/orders/${id}/cancel`, tokens.atencion);

async function deliverOnly(): Promise<void> {
  while (await app.get(EventDispatcher).dispatchOnce(clock.now())) continue;
}

async function processOnly(): Promise<void> {
  while (await app.get(ProcessNextStockCommandUseCase).execute()) continue;
}

// Procesa la cola con un decisor que falla para la variante, una hora por vuelta, hasta vaciarla.
async function exhaust(variantId: string): Promise<void> {
  const processing = app.get<StockCommandProcessingPort>(STOCK_COMMAND_PROCESSING);
  for (let round = 1; round <= 100; round++) {
    clock.advance(HOUR);
    if ((await processing.processNext(throwsFor(variantId), clock.now())) === null) return;
  }
  throw new Error('exhaust no terminó');
}

const orderRow = async (orderId: string) =>
  (
    await db().query('SELECT status, attention_reason, expire_reason FROM orders WHERE id = $1', [
      orderId,
    ])
  )[0];

const reservationStatus = async (reservationId: string): Promise<string> =>
  (await db().query('SELECT status FROM stock_reservations WHERE id = $1', [reservationId]))[0]
    .status;

const levelOf = async (variantId: string) =>
  (
    await db().query('SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1', [
      variantId,
    ])
  )[0];

const commandsOf = (reservationId: string, type: string) =>
  db().query(
    'SELECT status, reject_reason FROM stock_commands WHERE reservation_id = $1 AND type = $2',
    [reservationId, type]
  );

const salesOf = async (variantId: string): Promise<number> =>
  (
    await db().query(
      "SELECT count(*)::int AS n FROM stock_movements WHERE variant_id = $1 AND type_code = 'SALE'",
      [variantId]
    )
  )[0].n;

const eventCount = async (orderId: string, type: string): Promise<number> =>
  (
    await db().query(
      'SELECT count(*)::int AS n FROM domain_events WHERE aggregate_id = $1 AND type = $2',
      [orderId, type]
    )
  )[0].n;

// Un pedido CONFIRMING cuyo SELL todavía no llega a la cola (la entrega a inventario se retiene un
// mes) y que, pasados 121 s, la conciliación deja con SALE_NOT_APPLIED.
async function confirmingWithoutSale(): Promise<{ orderId: string; variantId: string }> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, orderId, 'CONFIRMING');
  await delayDeliveries(app, INVENTORY_SUBSCRIBER, MONTH);
  clock.advance(121_000);
  await reconcileOpen();
  expect(await orderRow(orderId)).toMatchObject({ attention_reason: 'SALE_NOT_APPLIED' });
  return { orderId, variantId };
}

async function cancelWhileRetrying(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, orderId, 'CONFIRMING');
  await deliverOnly();
  const processing = app.get<StockCommandProcessingPort>(STOCK_COMMAND_PROCESSING);
  await processing.processNext(throwsFor(variantId), clock.now());
  clock.advance(121_000);
  await reconcileOpen();
  const [reservationId] = await reservationsOf(app, orderId);

  const refused = await cancel(orderId).expect(409);

  expect(refused.body.error).toBe('SALE_IN_PROGRESS');
  expect(await orderRow(orderId)).toMatchObject({
    ...{ status: 'CONFIRMING', attention_reason: 'SALE_NOT_APPLIED' },
  });
  expect(await reservationStatus(reservationId!)).toBe('FROZEN');
  const read = await call(app, 'get', `/orders/${orderId}`, tokens.atencion).expect(200);
  expect(read.body.lines[0]).toMatchObject({ reservationStatus: 'FROZEN', salePending: true });
  await drainAll(app);
  expect((await orderRow(orderId)).status).toBe('PAID');
  expect(await commandsOf(reservationId!, 'SELL')).toHaveLength(1);
  expect([await salesOf(variantId), await eventCount(orderId, 'order.paid')]).toEqual([1, 1]);
}

async function cancelAfterSale(): Promise<void> {
  const { orderId, variantId } = await confirmingWithoutSale();
  await releaseDeliveries(app, INVENTORY_SUBSCRIBER, clock.now());
  await deliverOnly();
  await processOnly();
  expect(await orderRow(orderId)).toMatchObject({ status: 'CONFIRMING' });

  const refused = await cancel(orderId).expect(409);

  expect(refused.body.error).toBe('ORDER_TRANSITION_CONFLICT');
  expect((await orderRow(orderId)).status).toBe('PAID');
  expect(await salesOf(variantId)).toBe(1);
}

async function lateSaleAfterCancel(): Promise<void> {
  const { orderId, variantId } = await confirmingWithoutSale();
  const [reservationId] = await reservationsOf(app, orderId);

  const cancelled = await cancel(orderId).expect(200);
  await releaseDeliveries(app, INVENTORY_SUBSCRIBER, clock.now());
  await drainAll(app);

  expect(cancelled.body).toMatchObject({ status: 'CANCELLED' });
  expect(await commandsOf(reservationId!, 'SELL')).toEqual([
    { status: 'REJECTED', reject_reason: 'NOT_APPLICABLE' },
  ]);
  expect(await reservationStatus(reservationId!)).toBe('RELEASED');
  expect(await salesOf(variantId)).toBe(0);
  expect(await levelOf(variantId)).toEqual({ on_hand: 3, reserved: 0 });
}

async function bootNormal(): Promise<void> {
  clock = new FakeClock(new Date());
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
  tokens = await seedTokens(app);
}

const shutDown = async (): Promise<void> => app.close();
const emptyCatalog = async (): Promise<void> => resetCatalog(app);

describe('Pedido: cancelar con la venta en camino', () => {
  beforeAll(bootNormal);
  afterAll(shutDown);
  beforeEach(emptyCatalog);

  it(
    'OL «Cancel while the sale is still retrying»: 409 SALE_IN_PROGRESS y la venta termina',
    cancelWhileRetrying,
    30_000
  );
  it(
    'OL «Cancel after the sale applied a moment before»: 409 y el pedido queda PAID',
    cancelAfterSale,
    30_000
  );
  it(
    'OL «A late sale cannot follow a cancellation»: no hay SELL aplicado y el par vuelve',
    lateSaleAfterCancel,
    30_000
  );
});

// La reserva ACTIVE de la línea 1 sembrada en la base: el suscriptor de inventario falla, así que
// ningún RESERVE llega a la cola.
async function seedActive(orderId: string, variantId: string): Promise<string> {
  const [reservationId] = await reservationsOf(app, orderId);
  const input = {
    ...{ id: ReservationId.of(reservationId!), holderRef: HolderRef.of(orderId) },
    ...{ lineNo: 1, variantId: VariantId.of(variantId), units: 1 },
  };
  await insertReservation(db(), StockReservation.activate(input, clock.now(), 1800));
  await db().query('UPDATE stock_levels SET reserved = reserved + 1 WHERE variant_id = $1', [
    variantId,
  ]);
  return reservationId!;
}

// Un pedido cancelado que retiene su reserva FROZEN: estaba CONFIRMING con SALE_NOT_APPLIED y la
// liberación de su cancelación nunca llega a la cola (el suscriptor de inventario falla).
async function cancelledHolding(): Promise<{ orderId: string; variantId: string; id: string }> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  const id = await seedActive(orderId, variantId);
  await reconcileOpen();
  const confirmedBy = randomUUID();
  await app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy, maxWaitMs: 0 });
  clock.advance(121_000);
  await reconcileOpen();
  await app.get(CancelOrderUseCase).execute({ orderId, by: randomUUID() });
  expect(await orderRow(orderId)).toMatchObject({ status: 'CANCELLED' });
  expect(await reservationStatus(id)).toBe('FROZEN');
  return { orderId, variantId, id };
}

async function releaseLost(): Promise<void> {
  const { orderId, variantId, id } = await cancelledHolding();
  clock.advance(120_000);

  await reconcileAll(app);

  expect(await reservationStatus(id)).toBe('RELEASED');
  expect(await levelOf(variantId)).toEqual({ on_hand: 3, reserved: 0 });
  expect(await commandsOf(id, 'RELEASE')).toEqual([{ status: 'APPLIED', reject_reason: null }]);
  expect((await orderRow(orderId)).status).toBe('CANCELLED');
}

async function releaseExhausted(): Promise<void> {
  const { variantId, id } = await cancelledHolding();
  clock.advance(120_000);
  await reconcileOpen();
  await exhaust(variantId);
  expect(await commandsOf(id, 'RELEASE')).toEqual([
    { status: 'REJECTED', reject_reason: 'PROCESSING_FAILED' },
  ]);
  expect(await reservationStatus(id)).toBe('FROZEN');

  await reconcileAll(app);

  expect(await reservationStatus(id)).toBe('RELEASED');
  expect(await commandsOf(id, 'RELEASE')).toEqual([{ status: 'APPLIED', reject_reason: null }]);
  expect(await levelOf(variantId)).toEqual({ on_hand: 3, reserved: 0 });
}

async function bootWithFailingInventory(): Promise<void> {
  clock = new FakeClock(new Date());
  const failing = failingSubscriber(INVENTORY_SUBSCRIBER);
  app = await startApp({
    overrides: [
      { token: CLOCK, useValue: clock },
      { token: OrderEventsSubscriber, useValue: failing },
    ],
    beforeInit: (current) => current.get(EventSubscriberRegistry).register(failing),
  });
}

describe('Pedido: cancelado que retiene su reserva', () => {
  beforeAll(bootWithFailingInventory);
  afterAll(shutDown);
  beforeEach(emptyCatalog);

  it(
    'OL «Release lost after cancelling a held order»: la conciliación la libera',
    releaseLost,
    30_000
  );
  it(
    'OL «Release retries exhausted after closing»: la conciliación la reabre y se libera',
    releaseExhausted,
    30_000
  );
});

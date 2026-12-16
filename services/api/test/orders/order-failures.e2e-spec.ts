import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  STOCK_COMMAND_PROCESSING,
  type StockCommandProcessingPort,
} from '../../src/inventory/application/ports/inventory.ports.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { throwsFor } from '../../src/inventory/testing/test-deciders.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { ReconcileOpenOrdersUseCase } from '../../src/orders/application/use-cases/reconcile-open-orders.use-case.js';
import { ReservationEventsSubscriber } from '../../src/orders/infrastructure/events/reservation-events.subscriber.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { exhaustDeliveries, failingSubscriber } from '../support/events.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

const ORDERS_SUBSCRIBER = 'orders.reservation-events';
const HOUR = 3_600_000;
let app: INestApplication<App>;
let clock: FakeClock;

const db = (): DataSource => app.get(DataSource);
const lineOf = (variantId: string) => ({ variantId, units: 1 });

// Agota los comandos de la variante: `processNext` con un decisor que lanza para ella, con un futuro
// que avanza 1 h por vuelta hasta `null`. El reloj de la app avanza con el futuro, así los eventos que
// publica el procesamiento quedan disponibles para `drainAll`.
async function exhaust(variantId: string): Promise<void> {
  const processing = app.get<StockCommandProcessingPort>(STOCK_COMMAND_PROCESSING);
  for (let round = 1; round <= 100; round++) {
    clock.advance(HOUR);
    if ((await processing.processNext(throwsFor(variantId), clock.now())) === null) return;
  }
  throw new Error('exhaust no terminó');
}

// Entrega lo pendiente sin procesar la cola de stock.
async function deliverOnly(): Promise<void> {
  while (await app.get(EventDispatcher).dispatchOnce(clock.now())) continue;
}

// Procesa la cola sin entregar eventos.
async function processOnly(): Promise<void> {
  while (await app.get(ProcessNextStockCommandUseCase).execute()) continue;
}

// Retiene el carril de la reserva: corre su SELL pendiente un año, para que la prueba procese antes
// los comandos de otro carril (CANDIDATES toma los carriles por `seq`).
const holdSell = (reservationId: string): Promise<unknown> =>
  db().query(
    "UPDATE stock_commands SET available_at = $2 WHERE reservation_id = $1 AND type = 'SELL' AND status = 'PENDING'",
    [reservationId, new Date(clock.now().getTime() + 365 * 24 * HOUR)]
  );

const releaseSell = (reservationId: string): Promise<unknown> =>
  db().query(
    "UPDATE stock_commands SET available_at = $2 WHERE reservation_id = $1 AND type = 'SELL' AND status = 'PENDING'",
    [reservationId, clock.now()]
  );

type OrderRow = {
  status: string;
  reject_reason: string | null;
  expire_reason: string | null;
  attention_reason: string | null;
  claimed: boolean;
};
const orderRow = async (orderId: string): Promise<OrderRow> =>
  (
    await db().query(
      `SELECT status, reject_reason, expire_reason, attention_reason,
              payment_claimed_at IS NOT NULL AS claimed FROM orders WHERE id = $1`,
      [orderId]
    )
  )[0];

type CommandRow = { status: string; reject_reason: string | null; attempts: number };
const commandOf = async (reservationId: string, type: string): Promise<CommandRow> =>
  (
    await db().query(
      'SELECT status, reject_reason, attempts FROM stock_commands WHERE reservation_id = $1 AND type = $2',
      [reservationId, type]
    )
  )[0];

const liveReservations = async (orderId: string): Promise<number> =>
  (
    await db().query(
      "SELECT 1 FROM stock_reservations WHERE holder_ref = $1 AND status IN ('ACTIVE','FROZEN')",
      [orderId]
    )
  ).length;

const linesOf = async (orderId: string): Promise<{ status: string; reservation_id: string }[]> =>
  db().query(
    'SELECT reservation_status AS status, reservation_id FROM order_lines WHERE order_id = $1 ORDER BY line_no',
    [orderId]
  );

const salesOf = async (variantId: string): Promise<number> =>
  (
    await db().query("SELECT 1 FROM stock_movements WHERE variant_id = $1 AND type_code = 'SALE'", [
      variantId,
    ])
  ).length;

const attentionsOf = async (orderId: string): Promise<string[]> =>
  (
    await db().query(
      "SELECT payload->>'reason' AS reason FROM domain_events WHERE aggregate_id = $1 AND type = 'order.attention_required' ORDER BY seq",
      [orderId]
    )
  ).map((row: { reason: string }) => row.reason);

const confirm = (orderId: string) =>
  app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy: randomUUID(), maxWaitMs: 0 });

async function twoLineOrder(): Promise<{ orderId: string; a: string; b: string }> {
  const [a, b] = [await stockedVariant(app, 3), await stockedVariant(app, 3)];
  const orderId = await placeTestOrder(app, { lines: [lineOf(a), lineOf(b)] });
  return { orderId, a, b };
}

function reserveFailureCases(): void {
  it('OL «Reservation processing failed without payment»: REJECTED con PROCESSING_FAILED', async () => {
    const { orderId, b } = await twoLineOrder();
    await deliverOnly();

    await exhaust(b);
    await drainAll(app);

    const row = await orderRow(orderId);
    expect(row).toMatchObject({ status: 'REJECTED', reject_reason: 'PROCESSING_FAILED' });
    expect(await liveReservations(orderId)).toBe(0);
  }, 30_000);

  it('OL «Stock processing failed with a claimed payment»: EXPIRED con STOCK_PROCESSING_FAILED', async () => {
    const variantId = await stockedVariant(app, 3);
    const orderId = await placeTestOrder(app, { lines: [lineOf(variantId)] });
    await bringOrderTo(app, orderId, 'EXPIRED');
    await confirm(orderId);
    await deliverOnly();

    await exhaust(variantId);
    await drainAll(app);

    const row = await orderRow(orderId);
    expect(row).toMatchObject({ status: 'EXPIRED', expire_reason: 'STOCK_PROCESSING_FAILED' });
    expect(row.claimed).toBe(true);
  }, 30_000);
}

function partialSaleCases(): void {
  it('OL «Partial sale then late payment»: sigue CONFIRMING y confirmar otra vez no cambia nada', async () => {
    const { orderId, a, b } = await twoLineOrder();
    await bringOrderTo(app, orderId, 'CONFIRMING');
    await deliverOnly();
    await exhaust(b);
    await drainAll(app);
    const notApplied = { status: 'CONFIRMING', attention_reason: 'SALE_NOT_APPLIED' };
    expect(await orderRow(orderId)).toMatchObject(notApplied);
    const lines = await linesOf(orderId);
    expect(lines.map((line) => line.status)).toEqual(['SOLD', 'ACTIVE']);

    await confirm(orderId);
    await drainAll(app);

    expect(await orderRow(orderId)).toMatchObject(notApplied);
    expect(await linesOf(orderId)).toEqual(lines);
    expect(await liveReservations(orderId)).toBe(1);
    expect([await salesOf(a), await salesOf(b)]).toEqual([1, 0]);
  }, 30_000);
}

// Agota el SELL de la línea 2 con el SELL de la línea 1 retenido en su carril; devuelve las reservas.
async function failSecondSellFirst(orderId: string, b: string): Promise<string[]> {
  const [first, second] = await reservationsOf(app, orderId);
  await holdSell(first!);
  await exhaust(b);
  const failed = { status: 'REJECTED', reject_reason: 'PROCESSING_FAILED' };
  expect(await commandOf(second!, 'SELL')).toMatchObject(failed);
  expect(await commandOf(first!, 'SELL')).toMatchObject({ status: 'PENDING', attempts: 0 });
  return [first!, second!];
}

function lateSaleCases(): void {
  it('OL «Sale that arrives after the sale failure»: sigue CONFIRMING con un solo SALE_NOT_APPLIED', async () => {
    const { orderId, b } = await twoLineOrder();
    await bringOrderTo(app, orderId, 'CONFIRMING');
    await deliverOnly();
    const [first] = await failSecondSellFirst(orderId, b);

    await deliverOnly();
    await releaseSell(first!);
    await processOnly();
    expect(await commandOf(first!, 'SELL')).toMatchObject({ status: 'APPLIED' });
    await deliverOnly();

    const notApplied = { status: 'CONFIRMING', attention_reason: 'SALE_NOT_APPLIED' };
    expect(await orderRow(orderId)).toMatchObject(notApplied);
    expect((await linesOf(orderId))[0]!.status).toBe('SOLD');
    expect(await attentionsOf(orderId)).toEqual(['SALE_NOT_APPLIED']);
  }, 30_000);
}

describe('Pedido: fallos de procesamiento y ventas parciales', () => {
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

  describe('reservas que agotan sus reintentos', reserveFailureCases);
  describe('venta parcial', partialSaleCases);
  describe('venta que llega después del fallo', lateSaleCases);
});

const reconcileOpen = () => app.get(ReconcileOpenOrdersUseCase).execute(null);

// Con el suscriptor de pedidos fallando, ningún aviso concilia: el pedido avanza con la conciliación
// periódica. Lo deja CONFIRMING con sus dos SELL en cola.
async function confirmingWithoutNotices(): Promise<{ orderId: string; a: string; b: string }> {
  const order = await twoLineOrder();
  await drainAll(app);
  await reconcileOpen();
  expect((await orderRow(order.orderId)).status).toBe('RESERVED');
  await confirm(order.orderId);
  await deliverOnly();
  return order;
}

const soldDeliveryStatus = async (): Promise<string[]> =>
  (
    await db().query(
      `SELECT d.status FROM event_deliveries d JOIN domain_events e ON e.id = d.event_id
       WHERE e.type = 'reservation.sold' AND d.subscriber = $1`,
      [ORDERS_SUBSCRIBER]
    )
  ).map((row: { status: string }) => row.status);

// La venta de la línea 2 falla con la de la línea 1 retenida; la conciliación periódica deja el pedido
// CONFIRMING con SALE_NOT_APPLIED, y la prueba lo pasa a EXPIRED con SQL (las rutas ya no llegan) antes
// de confirmar el pago tardío con la línea 1 todavía sin vender. Devuelve las dos reservas de la línea
// 1: la vieja y la nueva.
async function latePaymentBeforeTheSale(orderId: string, b: string): Promise<string[]> {
  const [first] = await failSecondSellFirst(orderId, b);
  await reconcileOpen();
  await db().query(
    "UPDATE orders SET status = 'EXPIRED', expire_reason = 'SALE_NOT_APPLIED' WHERE id = $1",
    [orderId]
  );
  const expired = { status: 'EXPIRED', expire_reason: 'SALE_NOT_APPLIED' };
  expect(await orderRow(orderId)).toMatchObject(expired);
  await deliverOnly();
  await confirm(orderId);
  await deliverOnly();
  return [first!, (await reservationsOf(app, orderId))[0]!];
}

function heldLineCases(): void {
  it('OL «Line already held by a sold reservation»: RESERVED con la línea 1 SOLD y una sola venta', async () => {
    const { orderId, a, b } = await confirmingWithoutNotices();
    const [first, newFirst] = await latePaymentBeforeTheSale(orderId, b);

    await releaseSell(first!);
    await drainAll(app);
    await exhaustDeliveries(app, ORDERS_SUBSCRIBER);
    expect(await soldDeliveryStatus()).toEqual(['needs_review']);
    const held = { reject_reason: 'LINE_ALREADY_HELD' };
    expect(await commandOf(newFirst!, 'RESERVE')).toMatchObject(held);
    await reconcileOpen();

    const row = await orderRow(orderId);
    expect(row).toMatchObject({ status: 'RESERVED', attention_reason: 'PAYMENT_TO_CONFIRM' });
    expect(row.expire_reason).toBeNull();
    expect((await linesOf(orderId))[0]).toEqual({ status: 'SOLD', reservation_id: first });
    expect(await salesOf(a)).toBe(1);
  }, 30_000);
}

describe('Pedido: el aviso de una venta se pierde', () => {
  beforeAll(async () => {
    clock = new FakeClock(new Date());
    const failing = failingSubscriber(ORDERS_SUBSCRIBER);
    app = await startApp({
      overrides: [
        { token: CLOCK, useValue: clock },
        { token: ReservationEventsSubscriber, useValue: failing },
      ],
      beforeInit: (current) => current.get(EventSubscriberRegistry).register(failing),
    });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetCatalog(app);
  });

  describe('línea ocupada por una reserva vendida', heldLineCases);
});

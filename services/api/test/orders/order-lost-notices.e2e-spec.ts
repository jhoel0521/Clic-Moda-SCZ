import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { SweepDueReservationsUseCase } from '../../src/inventory/application/use-cases/sweep-due-reservations.use-case.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationActivated } from '../../src/inventory/domain/events/reservation-events.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import { OrderEventsSubscriber } from '../../src/inventory/infrastructure/events/order-events.subscriber.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { ReconcileOpenOrdersUseCase } from '../../src/orders/application/use-cases/reconcile-open-orders.use-case.js';
import { ReservationEventsSubscriber } from '../../src/orders/infrastructure/events/reservation-events.subscriber.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import type { EventSubscriber } from '../../src/shared/application/events/event.types.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { EventOutbox } from '../../src/shared/infrastructure/events/event-outbox.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { insertReservation } from '../inventory/inventory-sql.js';
import { delayDeliveries, exhaustDeliveries, failingSubscriber } from '../support/events.js';
import { resetCatalog, startApp } from '../support/http.js';
import { placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

const ORDERS_SUBSCRIBER = 'orders.reservation-events';
const INVENTORY_SUBSCRIBER = 'inventory.order-events';
let app: INestApplication<App>;
let clock: FakeClock;

const db = (): DataSource => app.get(DataSource);
const reconcileOpen = () => app.get(ReconcileOpenOrdersUseCase).execute(null);
const confirm = (orderId: string) =>
  app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy: randomUUID(), maxWaitMs: 0 });

// Arranca la app con el reloj inyectado y `token` reemplazado por un suscriptor que falla siempre.
function bootWithFailing(token: unknown, name: string): void {
  beforeAll(async () => {
    clock = new FakeClock(new Date());
    const failing: EventSubscriber = failingSubscriber(name);
    app = await startApp({
      overrides: [
        { token: CLOCK, useValue: clock },
        { token, useValue: failing },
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
}

type OrderRow = { status: string; expire_reason: string | null; attention_reason: string | null };
const orderRow = async (orderId: string): Promise<OrderRow> =>
  (
    await db().query('SELECT status, expire_reason, attention_reason FROM orders WHERE id = $1', [
      orderId,
    ])
  )[0];

const lineStatuses = async (orderId: string): Promise<string[]> =>
  (
    await db().query(
      'SELECT reservation_status AS status FROM order_lines WHERE order_id = $1 ORDER BY line_no',
      [orderId]
    )
  ).map((row: { status: string }) => row.status);

const eventPayloads = (
  orderId: string,
  type: string
): Promise<{ payload: Record<string, unknown> }[]> =>
  db().query(
    'SELECT payload FROM domain_events WHERE aggregate_id = $1 AND type = $2 ORDER BY seq',
    [orderId, type]
  );

function saleNoticeLostCases(): void {
  it('OL «Sales applied but the notice was lost»: la pasada lo deja PAID con order.paid', async () => {
    const variantId = await stockedVariant(app, 3);
    const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
    await drainAll(app);
    await reconcileOpen();
    expect((await orderRow(orderId)).status).toBe('RESERVED');
    await confirm(orderId);
    await drainAll(app);
    await exhaustDeliveries(app, ORDERS_SUBSCRIBER);
    expect((await orderRow(orderId)).status).toBe('CONFIRMING');

    await reconcileOpen();

    expect((await orderRow(orderId)).status).toBe('PAID');
    expect(await lineStatuses(orderId)).toEqual(['SOLD']);
    expect(await eventPayloads(orderId, 'order.paid')).toHaveLength(1);
  }, 30_000);
}

describe('Pedido: el suscriptor de pedidos pierde los avisos', () => {
  bootWithFailing(ReservationEventsSubscriber, ORDERS_SUBSCRIBER);
  describe('ventas aplicadas sin aviso', saleNoticeLostCases);
});

const AGENT_PHONE = '+59171112222';
const agentOrder = async (variantId: string) =>
  placeTestOrder(app, { lines: [{ variantId, units: 2 }], source: 'AGENT', phone: AGENT_PHONE });

function neverAnsweredCases(): void {
  it('OL «Reservation command never answered»: EXPIRED con RESERVING_TIMEOUT y sin contar para el tope', async () => {
    const variantId = await stockedVariant(app, 5);
    const orderId = await agentOrder(variantId);
    await exhaustDeliveries(app, INVENTORY_SUBSCRIBER);
    clock.advance(120_000);

    await reconcileOpen();

    expect(await orderRow(orderId)).toMatchObject({
      status: 'EXPIRED',
      expire_reason: 'RESERVING_TIMEOUT',
    });
    const [expired] = await eventPayloads(orderId, 'order.expired');
    const [reservationId] = await reservationsOf(app, orderId);
    expect(expired!.payload.release).toEqual([{ reservationId, variantId, units: 2 }]);
    await expect(agentOrder(variantId)).resolves.toEqual(expect.any(String));
  }, 30_000);
}

// La reserva ACTIVE de la línea 1, sembrada en la base con `reserved` coherente: el suscriptor de
// inventario falla, así que ningún RESERVE llega a la cola.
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

// Un pedido RESERVED de un par: su reserva sembrada y una pasada de conciliación.
async function reservedOrder(): Promise<{
  orderId: string;
  variantId: string;
  reservationId: string;
}> {
  const variantId = await stockedVariant(app, 3);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  const reservationId = await seedActive(orderId, variantId);
  await reconcileOpen();
  expect((await orderRow(orderId)).status).toBe('RESERVED');
  return { orderId, variantId, reservationId };
}

const processOnly = async (): Promise<void> => {
  while (await app.get(ProcessNextStockCommandUseCase).execute()) continue;
};

// El pedido sigue CONFIRMING con SALE_NOT_APPLIED, su reserva FROZEN y las reservadas en 1.
async function expectHeldWithoutSale(ids: {
  orderId: string;
  variantId: string;
  reservationId: string;
}) {
  const { orderId, variantId, reservationId } = ids;
  expect(await orderRow(orderId)).toMatchObject({
    ...{ status: 'CONFIRMING', expire_reason: null },
    attention_reason: 'SALE_NOT_APPLIED',
  });
  const rows = await db().query('SELECT status FROM stock_reservations WHERE id = $1', [
    reservationId,
  ]);
  expect(rows[0].status).toBe('FROZEN');
  const sql = 'SELECT reserved FROM stock_levels WHERE variant_id = $1';
  expect((await db().query(sql, [variantId]))[0].reserved).toBe(1);
}

function neverRequestedCases(): void {
  it('OL «Sale never requested»: sigue CONFIRMING con SALE_NOT_APPLIED y la reserva FROZEN', async () => {
    const held = await reservedOrder();
    const { orderId } = held;
    await confirm(orderId);
    expect((await orderRow(orderId)).status).toBe('CONFIRMING');
    await exhaustDeliveries(app, INVENTORY_SUBSCRIBER);

    clock.advance(15 * 60_000);
    await app.get(SweepDueReservationsUseCase).execute();
    await processOnly();
    expect((await orderRow(orderId)).status).toBe('CONFIRMING');
    await reconcileOpen();

    await expectHeldWithoutSale(held);
    const attentions = await eventPayloads(orderId, 'order.attention_required');
    expect(attentions.map((row) => row.payload.reason)).toEqual(['SALE_NOT_APPLIED']);
  }, 30_000);
}

async function publishActivated(orderId: string, variantId: string, reservationId: string) {
  const input = {
    ...{ reservationId, holderRef: orderId, lineNo: 1, variantId },
    ...{ units: 1, status: 'ACTIVE' as const },
  };
  const event = ReservationActivated.of(input, 2, clock.now());
  const { type, aggregateId, occurredAt } = event;
  const payload = { ...event.toPayload() };
  await db().transaction((manager) =>
    app.get(EventOutbox).publish(manager, { type, aggregateId, occurredAt, payload })
  );
}

function contentCases(): void {
  it('OL «The notice content is not used»: un reservation.activated con la reserva EXPIRED lo deja EXPIRED', async () => {
    const { orderId, variantId, reservationId } = await reservedOrder();
    clock.advance(1801_000);
    await app.get(SweepDueReservationsUseCase).execute();
    await processOnly();
    await delayDeliveries(app, ORDERS_SUBSCRIBER, 3_600_000);
    expect((await orderRow(orderId)).status).toBe('RESERVED');

    await publishActivated(orderId, variantId, reservationId);
    await drainAll(app);

    expect(await orderRow(orderId)).toMatchObject({ status: 'EXPIRED', expire_reason: 'TTL' });
  }, 30_000);
}

describe('Pedido: el suscriptor de inventario pierde los eventos del pedido', () => {
  bootWithFailing(OrderEventsSubscriber, INVENTORY_SUBSCRIBER);
  describe('comando de reserva sin respuesta', neverAnsweredCases);
  describe('venta nunca pedida', neverRequestedCases);
  describe('el contenido del aviso no se usa', contentCases);
});

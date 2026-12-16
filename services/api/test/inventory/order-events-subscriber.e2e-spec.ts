import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import { OrderPlaced } from '../../src/orders/domain/events/order-events.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import {
  EventOutbox,
  type PublishableEvent,
} from '../../src/shared/infrastructure/events/event-outbox.js';
import { resetCatalog, startApp } from '../support/http.js';
import { drainAll, stockedVariant } from '../support/work.js';

const SUBSCRIBER = 'inventory.order-events';
let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);

// Entrega todo lo pendiente sin procesar la cola: los comandos quedan PENDING.
async function deliverOnly(): Promise<void> {
  while (await app.get(EventDispatcher).dispatchOnce()) continue;
}

function publish(event: PublishableEvent): Promise<string> {
  return db().transaction((manager) => app.get(EventOutbox).publish(manager, event));
}

type CommandRow = { type: string; status: string; variant_id: string; reservation_id: string };
const commands = (): Promise<CommandRow[]> =>
  db().query(
    'SELECT type, status, variant_id, reservation_id FROM stock_commands ORDER BY seq'
  ) as Promise<CommandRow[]>;

const deliveryOf = async (eventId: string): Promise<{ id: string; status: string }> =>
  (
    await db().query(
      'SELECT id, status FROM event_deliveries WHERE event_id = $1 AND subscriber = $2',
      [eventId, SUBSCRIBER]
    )
  )[0];

function enqueuedCases(): void {
  it('SCQ «Reservation command enqueued by the system»: RESERVE PENDING sin rutas de inventario', async () => {
    const variantId = await stockedVariant(app, 3);
    await app.get(PlaceOrderUseCase).execute({
      ...{ source: 'STAFF', customer: { phone: '+59170000001', name: null }, cartCode: null },
      ...{ lines: [{ variantId, units: 1 }], deliveryMode: 'PICKUP', ref: null },
      ...{ recipientName: null, idempotencyKey: `clave-${randomUUID()}`, createdBy: null },
    });

    await deliverOnly();

    const rows = await commands();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'RESERVE', status: 'PENDING', variant_id: variantId });
  }, 30_000);
}

// Un order.placed de un intento nuevo: libera una reserva vieja y pide dos líneas nuevas.
async function placedWithRelease(variantId: string) {
  const orderId = randomUUID();
  const fields = { orderId, number: 1, customerId: randomUUID(), attempt: 2 };
  const line = (lineNo: number) => ({ reservationId: randomUUID(), variantId, units: 1, lineNo });
  const lines = [line(1), line(2)];
  const release = [{ reservationId: randomUUID(), variantId, units: 1 }];
  const event = new OrderPlaced({ ...fields, status: 'RESERVING' }, lines, release, new Date());
  const { type, aggregateId, occurredAt } = event;
  const eventId = await publish({
    type,
    aggregateId,
    occurredAt,
    payload: { ...event.toPayload() },
  });
  return { eventId, lines, release };
}

// Devuelve una entrega ya ejecutada a pendiente, disponible desde su evento: se ejecutará otra vez.
const runAgain = (deliveryId: string): Promise<unknown> =>
  db().query(
    `UPDATE event_deliveries d SET status = 'pending', executed_at = NULL, available_at = e.occurred_at
     FROM domain_events e WHERE e.id = d.event_id AND d.id = $1`,
    [deliveryId]
  );

function repeatedCases(): void {
  it('SR «Repeated delivery of an order event»: un RESERVE por línea y un RELEASE por reserva', async () => {
    const variantId = await stockedVariant(app, 3);
    const { eventId, lines, release } = await placedWithRelease(variantId);
    await deliverOnly();
    const delivery = await deliveryOf(eventId);
    expect(delivery.status).toBe('executed');
    await runAgain(delivery.id);

    await deliverOnly();

    expect((await deliveryOf(eventId)).status).toBe('executed');
    const rows = await commands();
    expect(rows.map((row) => [row.type, row.reservation_id])).toEqual([
      ['RELEASE', release[0]!.reservationId],
      ['RESERVE', lines[0]!.reservationId],
      ['RESERVE', lines[1]!.reservationId],
    ]);
  }, 30_000);
}

function unknownCases(): void {
  it('SR «Unknown event type»: una entrega de stock.applied queda ejecutada sin crear comandos', async () => {
    const variantId = await stockedVariant(app, 3);
    const payload = { variantId, delta: 3, onHandAfter: 3, availableAfter: 3 };
    const event = { type: 'stock.applied', aggregateId: variantId, payload };
    const eventId = await publish({ ...event, occurredAt: new Date() });

    await drainAll(app);

    expect((await deliveryOf(eventId)).status).toBe('executed');
    expect(await commands()).toEqual([]);
  }, 30_000);
}

describe('Suscriptor de inventario de los eventos del pedido', () => {
  describe('encolado por el sistema', enqueuedCases);
  describe('entrega repetida', repeatedCases);
  describe('tipo desconocido', unknownCases);
});

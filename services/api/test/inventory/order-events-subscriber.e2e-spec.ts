import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import {
  OrderPairsReturned,
  OrderPlaced,
  OrderReturned,
} from '../../src/orders/domain/events/order-events.js';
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

type ReturnedLine = { lineNo: number; variantId: string; units: number };

// Publica un order.returned como lo haría el cierre del pedido, con `EventOutbox.publish`.
async function publishReturned(lines: ReturnedLine[]): Promise<string> {
  const fields = { orderId: randomUUID(), number: 12, customerId: randomUUID(), attempt: 1 };
  const event = new OrderReturned({ ...fields, status: 'PAID' }, randomUUID(), lines, new Date());
  const { type, aggregateId, occurredAt } = event;
  return publish({ type, aggregateId, occurredAt, payload: { ...event.toPayload() } });
}

// Publica un order.pairs_returned como lo haría la devolución `PAIRS`, con `EventOutbox.publish`.
async function publishPairsReturned(
  orderId: string,
  refundNo: number,
  lines: ReturnedLine[]
): Promise<string> {
  const fields = { orderId, number: 12, customerId: randomUUID(), attempt: 1 };
  const event = new OrderPairsReturned(
    { ...fields, status: 'DELIVERED' },
    refundNo,
    randomUUID(),
    lines,
    new Date()
  );
  const { type, aggregateId, occurredAt } = event;
  return publish({ type, aggregateId, occurredAt, payload: { ...event.toPayload() } });
}

type StockRow = { on_hand: number; movements: number; type_codes: string[] | null };
const stockOf = async (variantId: string): Promise<StockRow> =>
  (
    await db().query(
      `SELECT COALESCE(l.on_hand, 0)::int AS on_hand,
              (SELECT count(*)::int FROM stock_movements m WHERE m.variant_id = $1) AS movements,
              (SELECT array_agg(m.type_code) FROM stock_movements m WHERE m.variant_id = $1) AS type_codes
       FROM (SELECT $1::uuid AS id) v LEFT JOIN stock_levels l ON l.variant_id = v.id`,
      [variantId]
    )
  )[0];

function returnedCases(): void {
  it('OD «Returned pairs go back to stock once»: el par vuelve con su movimiento «Devolución de cliente»', async () => {
    const [kept, other] = [await stockedVariant(app, 1), await stockedVariant(app, 1)];
    await publishReturned([{ lineNo: 1, variantId: kept, units: 2 }]);

    await drainAll(app);

    const types = ['CUSTOMER_RETURN'];
    expect(await stockOf(kept)).toEqual({ on_hand: 3, movements: 1, type_codes: types });
    expect((await stockOf(other)).on_hand).toBe(1);
    const [row] = await commands();
    expect(row).toMatchObject({ type: 'RECEIVE', status: 'APPLIED', variant_id: kept });
  }, 30_000);

  it('OD «Returned pairs go back to stock once»: repetir la entrega no suma dos veces', async () => {
    const variantId = await stockedVariant(app, 1);
    const eventId = await publishReturned([{ lineNo: 1, variantId, units: 1 }]);
    await drainAll(app);
    await runAgain((await deliveryOf(eventId)).id);

    await drainAll(app);

    expect((await deliveryOf(eventId)).status).toBe('executed');
    expect(await stockOf(variantId)).toMatchObject({ on_hand: 2, movements: 1 });
  }, 30_000);
}

function pairsReturnedCases(): void {
  it('OR «Given-back pairs return to stock once»: Good pair back on sale', async () => {
    const variantId = await stockedVariant(app, 1);
    await publishPairsReturned(randomUUID(), 1, [{ lineNo: 1, variantId, units: 1 }]);

    await drainAll(app);

    const types = ['CUSTOMER_RETURN'];
    expect(await stockOf(variantId)).toEqual({ on_hand: 2, movements: 1, type_codes: types });
  }, 30_000);

  it('OR «Given-back pairs return to stock once»: Two refunds of one line', async () => {
    const variantId = await stockedVariant(app, 1);
    const [orderId, lines] = [randomUUID(), [{ lineNo: 1, variantId, units: 1 }]];
    await publishPairsReturned(orderId, 1, lines);
    await publishPairsReturned(orderId, 2, lines);

    await drainAll(app);

    expect(await stockOf(variantId)).toMatchObject({ on_hand: 3, movements: 2 });
  }, 30_000);
}

function pairsReturnedTwiceCases(): void {
  it('OR «Given-back pairs return to stock once»: Delivered twice by the engine', async () => {
    const variantId = await stockedVariant(app, 1);
    const lines = [{ lineNo: 1, variantId, units: 1 }];
    const eventId = await publishPairsReturned(randomUUID(), 1, lines);
    await drainAll(app);
    await runAgain((await deliveryOf(eventId)).id);

    await drainAll(app);

    expect((await deliveryOf(eventId)).status).toBe('executed');
    expect(await stockOf(variantId)).toMatchObject({ on_hand: 2, movements: 1 });
  }, 30_000);

  it('OR «Given-back pairs return to stock once»: entra aunque la variante esté desactivada', async () => {
    const variantId = await stockedVariant(app, 1);
    await db().query('UPDATE product_variants SET active = false WHERE id = $1', [variantId]);
    await publishPairsReturned(randomUUID(), 1, [{ lineNo: 1, variantId, units: 1 }]);

    await drainAll(app);

    expect(await stockOf(variantId)).toMatchObject({ on_hand: 2, movements: 1 });
  }, 30_000);
}

function returnedOldKeyCases(): void {
  it('un order.returned guardado sin refundNo conserva su clave order-return', async () => {
    const variantId = await stockedVariant(app, 1);
    await publishReturned([{ lineNo: 1, variantId, units: 1 }]);

    await drainAll(app);

    const rows = await db().query('SELECT idempotency_key AS key FROM stock_commands');
    expect(rows.map((row: { key: string }) => row.key.split(':')[0])).toEqual(['order-return']);
  }, 30_000);
}

function switchedOffCases(): void {
  it('OD «Type or variant switched off»: con el tipo y la variante apagados entra como «Ingreso»', async () => {
    const variantId = await stockedVariant(app, 1);
    await db().query("UPDATE movement_types SET active = false WHERE code = 'CUSTOMER_RETURN'");
    await db().query('UPDATE product_variants SET active = false WHERE id = $1', [variantId]);
    await publishReturned([{ lineNo: 1, variantId, units: 1 }]);

    await drainAll(app);

    expect(await stockOf(variantId)).toEqual({ on_hand: 2, movements: 1, type_codes: ['RECEIVE'] });
  }, 30_000);

  it('repetir la entrega con el tipo apagado entre medio no suma dos veces', async () => {
    const variantId = await stockedVariant(app, 1);
    const eventId = await publishReturned([{ lineNo: 1, variantId, units: 1 }]);
    await drainAll(app);
    await db().query("UPDATE movement_types SET active = false WHERE code = 'CUSTOMER_RETURN'");
    await runAgain((await deliveryOf(eventId)).id);

    await drainAll(app);

    expect((await deliveryOf(eventId)).status).toBe('executed');
    expect(await stockOf(variantId)).toMatchObject({ on_hand: 2, movements: 1 });
  }, 30_000);
}

function noLinesCases(): void {
  it('un order.returned sin líneas se ejecuta sin crear comandos', async () => {
    const eventId = await publishReturned([]);

    await drainAll(app);

    expect((await deliveryOf(eventId)).status).toBe('executed');
    expect(await commands()).toEqual([]);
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
  describe('pares que vuelven', returnedCases);
  describe('pares de una devolución', pairsReturnedCases);
  describe('pares de una devolución: entrega repetida y variante apagada', pairsReturnedTwiceCases);
  describe('order.returned sin refundNo', returnedOldKeyCases);
  describe('pares que vuelven, con el tipo apagado', switchedOffCases);
  describe('cierre sin pares que vuelvan', noLinesCases);
  describe('tipo desconocido', unknownCases);
});

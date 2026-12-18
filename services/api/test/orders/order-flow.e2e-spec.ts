import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CancelOrderUseCase } from '../../src/orders/application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import { CLOCK, type ClockPort } from '../../src/shared/application/clock.port.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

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
const one = (variantId: string) => [{ variantId, units: 1 }];

type OrderRow = { status: string; attention_reason: string | null };
const orderRow = async (orderId: string): Promise<OrderRow> =>
  (await db().query('SELECT status, attention_reason FROM orders WHERE id = $1', [orderId]))[0];

const reservationStatuses = async (orderId: string): Promise<string[]> =>
  (
    await db().query(
      'SELECT status FROM stock_reservations WHERE holder_ref = $1 ORDER BY line_no',
      [orderId]
    )
  ).map((row: { status: string }) => row.status);

const reservedOf = async (variantId: string): Promise<number> =>
  (await db().query('SELECT reserved FROM stock_levels WHERE variant_id = $1', [variantId]))[0]
    .reserved;

type EventRow = { type: string; payload: Record<string, unknown> };
const eventsOf = (aggregateId: string): Promise<EventRow[]> =>
  db().query('SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq', [
    aggregateId,
  ]);

// Entrega lo pendiente sin procesar la cola de stock (la cola «detenida»).
async function deliverOnly(): Promise<void> {
  const dispatcher = app.get(EventDispatcher);
  while (await dispatcher.dispatchOnce(app.get<ClockPort>(CLOCK).now())) continue;
}

function reservedCases(): void {
  it('OL «Pairs reserved»: el pedido pasa a RESERVED y se publica order.reserved', async () => {
    const orderId = await placeTestOrder(app, { lines: one(await stockedVariant(app, 3)) });

    await drainAll(app);

    expect((await orderRow(orderId)).status).toBe('RESERVED');
    expect((await eventsOf(orderId)).map((event) => event.type)).toContain('order.reserved');
  }, 30_000);

  it('OL «Multi-variant cart with stock»: RESERVED con las 3 reservas ACTIVE', async () => {
    const variants = [];
    for (let i = 0; i < 3; i++) variants.push(await stockedVariant(app, 2));
    const lines = variants.map((variantId) => ({ variantId, units: 1 }));
    const orderId = await placeTestOrder(app, { lines });

    await drainAll(app);

    expect((await orderRow(orderId)).status).toBe('RESERVED');
    expect(await reservationStatuses(orderId)).toEqual(['ACTIVE', 'ACTIVE', 'ACTIVE']);
  }, 30_000);
}

const commandOf = async (reservationId: string, type: string) =>
  (
    await db().query('SELECT status FROM stock_commands WHERE reservation_id = $1 AND type = $2', [
      reservationId,
      type,
    ])
  )[0];

function cancelCases(): void {
  it('OL «Cancel a reserved order» y SR «Cancelled order releases its pair»', async () => {
    const variantId = await stockedVariant(app, 3);
    const orderId = await placeTestOrder(app, { lines: one(variantId) });
    await bringOrderTo(app, orderId, 'RESERVED');
    const [reservationId] = await reservationsOf(app, orderId);
    expect(await reservedOf(variantId)).toBe(1);

    await app.get(CancelOrderUseCase).execute({ orderId, by: randomUUID() });
    await drainAll(app);

    expect((await orderRow(orderId)).status).toBe('CANCELLED');
    expect(await reservationStatuses(orderId)).toEqual(['RELEASED']);
    expect(await reservedOf(variantId)).toBe(0);
    expect(await commandOf(reservationId!, 'RELEASE')).toEqual({ status: 'APPLIED' });
    const types = (await eventsOf(reservationId!)).map((event) => event.type);
    expect(types).toContain('reservation.released');
  }, 30_000);
}

function cancelQueuedCases(): void {
  it('OL «Reservation activated after cancelling»: sigue CANCELLED y la reserva termina RELEASED', async () => {
    const variantId = await stockedVariant(app, 3);
    const orderId = await placeTestOrder(app, { lines: one(variantId) });
    await deliverOnly();
    const [reservationId] = await reservationsOf(app, orderId);
    expect(await commandOf(reservationId!, 'RESERVE')).toEqual({ status: 'PENDING' });

    await app.get(CancelOrderUseCase).execute({ orderId, by: randomUUID() });
    await drainAll(app);

    expect((await orderRow(orderId)).status).toBe('CANCELLED');
    expect(await reservationStatuses(orderId)).toEqual(['RELEASED']);
    expect(await reservedOf(variantId)).toBe(0);
  }, 30_000);
}

const movementsOf = (variantId: string): Promise<{ type_code: string }[]> =>
  db().query('SELECT type_code FROM stock_movements WHERE variant_id = $1', [variantId]);

function saleCases(): void {
  it('OL «Sale applied»: PAID sin motivo de atención, order.paid y un movimiento SALE', async () => {
    const variantId = await stockedVariant(app, 3);
    const orderId = await placeTestOrder(app, { lines: one(variantId) });

    await bringOrderTo(app, orderId, 'PAID');

    expect(await orderRow(orderId)).toEqual({ status: 'PAID', attention_reason: null });
    expect((await eventsOf(orderId)).map((event) => event.type)).toContain('order.paid');
    expect(await movementsOf(variantId)).toEqual([{ type_code: 'SALE' }]);
  }, 30_000);
}

const payloadOf = async (orderId: string, type: string) =>
  (await eventsOf(orderId)).find((event) => event.type === type)!.payload;

function shapeCases(): void {
  it('OL «Shape of order.placed and order.payment_confirmed»', async () => {
    const variants = [await stockedVariant(app, 3), await stockedVariant(app, 3)];
    const orderId = await placeTestOrder(app, { lines: variants.map((v) => one(v)[0]!) });
    await bringOrderTo(app, orderId, 'RESERVED');
    const confirmedBy = randomUUID();
    await app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy, maxWaitMs: 0 });

    const ids = await reservationsOf(app, orderId);
    const lines = ids.map((reservationId, i) => ({
      ...{ reservationId, lineNo: i + 1, variantId: variants[i], units: 1 },
    }));
    expect(await payloadOf(orderId, 'order.placed')).toMatchObject({ lines, release: [] });
    const confirmed = await payloadOf(orderId, 'order.payment_confirmed');
    expect(confirmed).toMatchObject({ lines, confirmedBy });
  }, 30_000);
}

const PHONE = '+59176543210';
const NAME = 'Clienta Secreta';
const RECIPIENT = 'Quien Recibe Secreto';

// Un pedido con nombre de clienta y de quien recibe, que recorre crear, apartar, confirmar y vender.
async function placeWithPersonalData(variantId: string): Promise<string> {
  const { order } = await app.get(PlaceOrderUseCase).execute({
    ...{ source: 'STAFF', customer: { phone: PHONE, name: NAME }, cartCode: null },
    ...{ lines: one(variantId), deliveryMode: 'PICKUP', ref: null, recipientName: RECIPIENT },
    ...{ idempotencyKey: `clave-${randomUUID()}`, createdBy: null },
  });
  return order.id;
}

const COMMON = {
  ...{ orderId: expect.any(String), number: expect.any(Number), customerId: expect.any(String) },
  ...{ attempt: 1, status: expect.any(String) },
};

function privacyCases(): void {
  it('OL «Common fields of every order event» y CR «Order event»: sin teléfono ni nombres', async () => {
    const paid = await placeWithPersonalData(await stockedVariant(app, 3));
    await bringOrderTo(app, paid, 'PAID');
    const cancelled = await placeWithPersonalData(await stockedVariant(app, 3));
    await bringOrderTo(app, cancelled, 'CANCELLED');
    await drainAll(app);

    const rows: { type: string; payload: string }[] = await db().query(
      "SELECT type, payload::text AS payload FROM domain_events WHERE type LIKE 'order.%'"
    );
    const types = new Set(rows.map((row) => row.type));
    expect([...types].sort()).toEqual([
      'order.cancelled',
      'order.paid',
      'order.payment_confirmed',
      'order.placed',
      'order.reserved',
    ]);
    for (const row of rows) {
      expect(JSON.parse(row.payload)).toMatchObject(COMMON);
      for (const secret of [PHONE, '76543210', NAME, RECIPIENT])
        expect(row.payload).not.toContain(secret);
    }
  }, 30_000);
}

describe('Pedido por la cola y los avisos', () => {
  describe('apartar', reservedCases);
  describe('cancelar', cancelCases);
  describe('cancelar con el RESERVE en cola', cancelQueuedCases);
  describe('vender', saleCases);
  describe('forma de los eventos', shapeCases);
  describe('sin datos de personas', privacyCases);
});

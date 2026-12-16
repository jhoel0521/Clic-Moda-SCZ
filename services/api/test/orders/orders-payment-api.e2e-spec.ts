import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { ListHolderReservationsUseCase } from '../../src/inventory/application/use-cases/list-holder-reservations.use-case.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { orderBody } from '../support/orders-api.js';
import { bringOrderTo, placeTestOrder, type ReachableStatus } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp();
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const confirm = (id: string, token?: string) =>
  call(app, 'post', `/orders/${id}/confirm-payment`, token ?? tokens.atencion);
const cancel = (id: string, token?: string) =>
  call(app, 'post', `/orders/${id}/cancel`, token ?? tokens.atencion);
const get = (id: string, token?: string) => call(app, 'get', `/orders/${id}`, token);
const prepared = (id: string, token?: string) => call(app, 'post', `/orders/${id}/prepared`, token);
const delivered = (id: string, token?: string) =>
  call(app, 'post', `/orders/${id}/delivered`, token);
const setDelivery = (id: string, token?: string) =>
  call(app, 'put', `/orders/${id}/delivery`, token, { deliveryMode: 'PICKUP' });

// Las seis acciones de un pedido con el token de Atención, para los casos de id desconocido.
const sixCalls = (id: string) => [
  ...[get(id, tokens.atencion), confirm(id), cancel(id)],
  ...[prepared(id, tokens.atencion), delivered(id, tokens.atencion)],
  setDelivery(id, tokens.atencion),
];

async function orderIn(status: ReachableStatus | 'RESERVING'): Promise<string> {
  const orderId = await placeTestOrder(app, {
    lines: [{ variantId: await stockedVariant(app, 5), units: 1 }],
  });
  if (status !== 'RESERVING') await bringOrderTo(app, orderId, status);
  return orderId;
}

async function rejectedOrder(): Promise<string> {
  const variantId = await stockedVariant(app, 0);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await drainAll(app);
  return orderId;
}

// Todo lo que una llamada rechazada o repetida podría haber cambiado.
async function snapshot() {
  return {
    orders: await db().query('SELECT * FROM orders ORDER BY id'),
    lines: await db().query('SELECT * FROM order_lines ORDER BY order_id, line_no'),
    events: (await db().query('SELECT count(*)::int AS n FROM domain_events'))[0].n,
  };
}

const orderRow = async (orderId: string) =>
  (await db().query('SELECT * FROM orders WHERE id = $1', [orderId]))[0];
const eventCount = async (orderId: string, type: string): Promise<number> =>
  (
    await db().query(
      'SELECT count(*)::int AS n FROM domain_events WHERE aggregate_id = $1 AND type = $2',
      [orderId, type]
    )
  )[0].n;
const meId = async (): Promise<string> =>
  (await call(app, 'get', '/auth/me', tokens.atencion)).body.id;

async function runsOutOfWait(): Promise<void> {
  const orderId = await orderIn('RESERVED');

  const res = await confirm(orderId).expect(202);

  expect(res.body).toMatchObject({ id: orderId, status: 'CONFIRMING' });
  expect(res.body.contact.customerPhone).toBe('+59170000001');
}

async function confirmTwice(): Promise<void> {
  const orderId = await orderIn('RESERVED');
  const [{ variant_id: variantId }] = await db().query(
    'SELECT variant_id FROM order_lines WHERE order_id = $1',
    [orderId]
  );

  await confirm(orderId).expect(202);
  await confirm(orderId).expect(202);
  await drainAll(app);

  expect((await get(orderId, tokens.atencion).expect(200)).body.status).toBe('PAID');
  expect(await eventCount(orderId, 'order.payment_confirmed')).toBe(1);
  expect(await eventCount(orderId, 'order.paid')).toBe(1);
  const sells =
    "SELECT count(*)::int AS n FROM stock_commands WHERE variant_id = $1 AND type_code = 'SALE'";
  expect((await db().query(sells, [variantId]))[0].n).toBe(1);
  const level = await db().query('SELECT on_hand FROM stock_levels WHERE variant_id = $1', [
    variantId,
  ]);
  expect(level[0].on_hand).toBe(4);
}

async function confirmClosed(): Promise<void> {
  const cancelled = await orderIn('CANCELLED');
  const rejected = await rejectedOrder();

  for (const orderId of [cancelled, rejected]) {
    const before = (await orderRow(orderId)).status;
    const res = await confirm(orderId).expect(409);

    expect(res.body).toMatchObject({ statusCode: 409, error: 'ORDER_TRANSITION_CONFLICT' });
    const row = await orderRow(orderId);
    expect(row).toMatchObject({ status: before, payment_claimed_by: await meId() });
    expect(row).toMatchObject({ attention_reason: 'PAYMENT_ON_CLOSED_ORDER' });
    expect(await eventCount(orderId, 'order.attention_required')).toBe(1);
  }
}

async function confirmWhileReserving(): Promise<void> {
  const orderId = await orderIn('RESERVING');

  const res = await confirm(orderId).expect(202);

  expect(res.body.status).toBe('RESERVING');
  expect(res.body.paymentClaimedAt).not.toBeNull();
  await drainAll(app);
  const after = await get(orderId, tokens.atencion).expect(200);
  expect(after.body).toMatchObject({ status: 'RESERVED', attentionReason: 'PAYMENT_TO_CONFIRM' });
}

describe('POST /orders/:id/confirm-payment', () => {
  it('OL «Confirmation that runs out of wait»: 202 CONFIRMING', runsOutOfWait);
  it('OL «Confirm twice»: termina PAID con un solo SELL', confirmTwice);
  it('OL «Confirm a closed order»: 409 con el pago anotado', confirmClosed);
  it(
    'OL «Confirming a reserving order answers 202» y «Confirm while still reserving»',
    confirmWhileReserving
  );
});

async function cancelTwice(): Promise<void> {
  const orderId = await orderIn('RESERVED');
  await cancel(orderId).expect(200);
  const before = await snapshot();

  const res = await cancel(orderId).expect(200);

  expect(res.body.status).toBe('CANCELLED');
  expect(await snapshot()).toEqual(before);
}

// Una cancelación rechazada con 409: el cuerpo trae el código y nada cambia.
async function cancelConflict(status: 'PAID' | 'CONFIRMING' | 'REJECTED'): Promise<void> {
  const orderId = status === 'REJECTED' ? await rejectedOrder() : await orderIn(status);
  const before = await snapshot();

  const res = await cancel(orderId).expect(409);

  expect(res.body).toMatchObject({ statusCode: 409, error: 'ORDER_TRANSITION_CONFLICT' });
  expect(await snapshot()).toEqual(before);
}

describe('POST /orders/:id/cancel', () => {
  it('OL «Cancel twice»: la segunda vez 200 sin cambios', cancelTwice);
  it('OL «Cancel a paid order» y «Error bodies»: 409 y nada cambia', () => cancelConflict('PAID'));
  it('OL «Cancel a confirming order»: 409 y nada cambia', () => cancelConflict('CONFIRMING'));
  it('OL «Cancel a rejected order»: 409 y nada cambia', () => cancelConflict('REJECTED'));
});

async function unknownOrder(): Promise<void> {
  const id = randomUUID();
  for (const res of await Promise.all(sixCalls(id))) {
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ statusCode: 404, error: 'ORDER_NOT_FOUND' });
  }
}

async function notAUuid(): Promise<void> {
  const before = await snapshot();
  for (const res of await Promise.all(sixCalls('abc'))) {
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('ORDER_NOT_FOUND');
  }
  expect(await snapshot()).toEqual(before);
}

async function rolesPerRoute(): Promise<void> {
  const [paid, reserved] = [await orderIn('PAID'), await orderIn('RESERVED')];
  const before = await snapshot();
  const create = (token?: string) =>
    call(app, 'post', '/orders', token, orderBody(randomUUID())).set(
      'Idempotency-Key',
      'clave-roles-1'
    );

  expect((await create()).status).toBe(401);
  expect((await create(tokens.despacho)).status).toBe(403);
  expect((await get(paid)).status).toBe(401);
  expect((await get(paid, tokens.despacho)).status).toBe(200);
  expect((await get(reserved)).status).toBe(401);
  const hidden = await get(reserved, tokens.despacho);
  expect([hidden.status, hidden.body.error]).toEqual([404, 'ORDER_NOT_FOUND']);
  expect([
    (await confirm(reserved, '')).status,
    (await confirm(reserved, tokens.despacho)).status,
  ]).toEqual([401, 403]);
  expect([
    (await cancel(reserved, '')).status,
    (await cancel(reserved, tokens.despacho)).status,
  ]).toEqual([401, 403]);
  expect(await snapshot()).toEqual(before);
}

// Las tres rutas de entrega: sin sesión 401; Despacho 200 sobre un pedido pagado y 404 sobre otro.
async function deliveryRolesPerRoute(): Promise<void> {
  const [reserved, toPrepare, toDeliver, toEdit] = [
    ...[await orderIn('RESERVED'), await orderIn('PAID')],
    ...[await orderIn('PAID'), await orderIn('PAID')],
  ];
  await prepared(toDeliver, tokens.atencion).expect(200);
  const before = await snapshot();
  const unpaid = [prepared, delivered, setDelivery].map((run) => run(reserved, tokens.despacho));
  const anonymous = [prepared, delivered, setDelivery].map((run) => run(toPrepare));

  expect((await Promise.all(anonymous)).map((res) => res.status)).toEqual([401, 401, 401]);
  const hidden = await Promise.all(unpaid);
  expect(hidden.map((res) => [res.status, res.body.error])).toEqual(
    Array(3).fill([404, 'ORDER_NOT_FOUND'])
  );
  expect(await snapshot()).toEqual(before);
  expect((await prepared(toPrepare, tokens.despacho)).status).toBe(200);
  expect((await delivered(toDeliver, tokens.despacho)).status).toBe(200);
  expect((await setDelivery(toEdit, tokens.despacho)).status).toBe(200);
}

describe('rutas de pedidos: ids y roles', () => {
  it('OL «Unknown order id»: 404 ORDER_NOT_FOUND en las seis rutas', unknownOrder);
  it('OL «Order id that is not a uuid»: 404 sin cambiar nada', notAUuid);
  it('OL «Roles per route»: 401 sin sesión, 403 o 404 con Despacho', rolesPerRoute);
  it('OL «Roles per route»: las tres rutas de entrega', deliveryRolesPerRoute);
});

async function readFails(action: 'confirm-payment' | 'cancel'): Promise<void> {
  const orderId = await orderIn('RESERVED');
  const before = await snapshot();
  const spy = vi
    .spyOn(app.get(ListHolderReservationsUseCase), 'execute')
    .mockRejectedValue(new Error('lectura'));

  try {
    await call(app, 'post', `/orders/${orderId}/${action}`, tokens.atencion).expect(500);
  } finally {
    spy.mockRestore();
  }

  expect(await snapshot()).toEqual(before);
  expect(await orderRow(orderId)).toMatchObject({ status: 'RESERVED', payment_claimed_at: null });
}

describe('lectura de reservas que falla', () => {
  it('OL «Confirm and cancel when the reservation read fails»: confirmar da 500', () =>
    readFails('confirm-payment'));
  it('OL «Confirm and cancel when the reservation read fails»: cancelar da 500', () =>
    readFails('cancel'));
});

async function saleMovement(): Promise<{ type_code: string; operator: string }[]> {
  return db().query(
    "SELECT type_code, operator FROM stock_movements WHERE type = 'WITHDRAW' ORDER BY occurred_at"
  );
}

async function attentionConfirms(): Promise<void> {
  const orderId = await orderIn('RESERVED');

  await confirm(orderId).expect(202);
  await drainAll(app);

  expect((await get(orderId, tokens.atencion)).body.status).toBe('PAID');
  expect(await saleMovement()).toEqual([{ type_code: 'SALE', operator: await meId() }]);
  const level = await db().query('SELECT on_hand FROM stock_levels ORDER BY on_hand');
  expect(level.map((row: { on_hand: number }) => row.on_hand)).toEqual([4]);
}

async function saleWithTypeInactive(): Promise<void> {
  const orderId = await orderIn('RESERVED');
  const types = '/inventory/movement-types/SALE';
  await call(app, 'patch', types, tokens.gerente, { active: false }).expect(200);

  await confirm(orderId).expect(202);
  await drainAll(app);

  expect((await get(orderId, tokens.atencion)).body.status).toBe('PAID');
  expect((await saleMovement()).map((movement) => movement.type_code)).toEqual(['SALE']);
}

describe('venta al confirmar el pago', () => {
  it(
    'WS «Attention confirms a payment»: baja la existencia con operador Atención',
    attentionConfirms
  );
  it(
    'MT «Sale of a reserved pair with the type inactive»: se vende con SALE',
    saleWithTypeInactive
  );
});

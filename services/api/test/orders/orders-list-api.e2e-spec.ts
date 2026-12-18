import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { orderBody, postOrder } from '../support/orders-api.js';
import { bringOrderTo, type ReachableStatus } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';
import {
  at,
  deskOrder,
  type DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import { insertDescribedVariant, seedDeskOrder } from './orders-sql.js';

let app: INestApplication<App>;
let tokens: StaffTokens;
let phoneSequence = 0;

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
const list = (query = '', token: string = tokens.atencion) =>
  call(app, 'get', `/orders${query}`, token);
const idsOf = (body: { items: { id: string }[] }): string[] => body.items.map((item) => item.id);

interface Placed {
  id: string;
  code: string;
}

// Un pedido de Atención de un par, con una clienta de teléfono propio, llevado al estado pedido.
async function placeOrder(
  variantId: string,
  status: ReachableStatus = 'RESERVED',
  name = 'Ana'
): Promise<Placed> {
  const phone = `+5917${String(++phoneSequence).padStart(7, '0')}`;
  const body = orderBody(variantId, { customer: { phone, name } });
  const created = await postOrder(app, tokens.atencion, body).expect(202);
  await bringOrderTo(app, created.body.id, status);
  return created.body;
}

const stocked = (): Promise<string> => stockedVariant(app, 5);

const SANDALIA = {
  ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
  photos: [{ position: 0, alt: 'Sandalia Mia beige', revision: 3, published: true }],
};

// La variante descrita de una sandalia, con stock; comparte producto por `slug`.
async function sandalia(size = '37'): Promise<string> {
  const variantId = await insertDescribedVariant(db(), { ...SANDALIA, size });
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 5)', [variantId]);
  return variantId;
}

async function rolesRow(): Promise<void> {
  await placeOrder(await stocked());
  const paid = await placeOrder(await stocked(), 'PAID');

  await call(app, 'get', '/orders').expect(401);
  const res = await list('', tokens.despacho).expect(200);

  expect(idsOf(res.body)).toEqual([paid.id]);
}

async function withoutSession(): Promise<void> {
  const res = await call(app, 'get', '/orders').expect(401);

  expect(res.body).toMatchObject({ statusCode: 401 });
}

function accessCases(): void {
  it('OL «Roles per route»: GET /orders da 401 sin sesión y 200 con Despacho, solo PAID', rolesRow);
  it('OD «Without session»: 401', withoutSession);
}

async function defaultGroup(): Promise<void> {
  const reserved = await placeOrder(await stocked());
  await placeOrder(await stocked(), 'PAID');
  await placeOrder(await stocked(), 'EXPIRED');
  const newest = await placeOrder(await stocked());
  // El último: un `drainAll` posterior lo pasaría a `PAID`.
  const confirming = await placeOrder(await stocked(), 'CONFIRMING');

  const res = await list().expect(200);

  expect(idsOf(res.body)).toEqual([confirming.id, newest.id, reserved.id]);
  expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 3 });
}

async function unknownGroup(): Promise<void> {
  const res = await list('?group=todos').expect(422);

  expect(res.body.issues.map((issue: { field: string }) => issue.field)).toEqual(['group']);
}

function groupCases(): void {
  it('OD «Default group»: solo RESERVED y CONFIRMING, el más nuevo primero', defaultGroup);
  it('OD «Unknown group»: 422 en group', unknownGroup);
}

async function dispatchAwaiting(): Promise<void> {
  await placeOrder(await stocked());
  const paid = await placeOrder(await stocked(), 'PAID');

  const res = await list('?group=awaiting', tokens.despacho).expect(200);

  expect(idsOf(res.body)).toEqual([paid.id]);
}

async function dispatchAttention(): Promise<void> {
  const paid = await placeOrder(await stocked(), 'PAID');
  const expired = await placeOrder(await stocked(), 'EXPIRED');
  await db().query("UPDATE orders SET attention_reason = 'EXPIRED_WITH_PAYMENT' WHERE id = $1", [
    expired.id,
  ]);

  const res = await list('?group=attention', tokens.despacho).expect(200);

  expect(idsOf(res.body)).toEqual([paid.id]);
}

async function dispatchSearches(): Promise<void> {
  const reserved = await placeOrder(await stocked());

  const res = await list(`?q=${reserved.code}`, tokens.despacho).expect(200);

  expect(res.body).toMatchObject({ items: [], total: 0 });
}

async function dispatchWithoutWebHold(): Promise<void> {
  await placeOrder(await stocked(), 'PAID');

  const res = await list('', tokens.despacho).expect(200);

  expect(res.body.webHold).toBeNull();
}

function dispatchCases(): void {
  it('OD «Dispatch asks for awaiting orders»: solo PAID', dispatchAwaiting);
  it('OD «Dispatch asks for the attention group»: solo el PAID', dispatchAttention);
  it('OD «Dispatch searches»: el código de un RESERVED da lista vacía', dispatchSearches);
  it('OD «Dispatch does not get the web hold»: webHold null', dispatchWithoutWebHold);
}

const setSequence = (value: number) =>
  db().query(`SELECT setval(pg_get_serial_sequence('orders','number'), ${value})`);

async function codeLoosely(): Promise<void> {
  await setSequence(11);
  const target = await placeOrder(await stocked());
  await placeOrder(await stocked());

  const res = await list('?q=a12').expect(200);

  expect(target.code).toBe('A-0012');
  expect(idsOf(res.body)).toEqual([target.id]);
}

async function productOnly(): Promise<void> {
  const first = await placeOrder(await sandalia());
  await placeOrder(await stocked());
  const second = await placeOrder(await sandalia('38'));

  const res = await list('?q=SANDALIA').expect(200);

  expect(idsOf(res.body)).toEqual([second.id, first.id]);
}

function searchCases(): void {
  it('OD «Code written loosely»: a12 trae solo A-0012', codeLoosely);
  it('OD «The customer only remembers the product»: SANDALIA trae sus pedidos', productOnly);
}

async function itemShape(): Promise<void> {
  const placed = await placeOrder(await sandalia());

  const res = await list().expect(200);

  const [item] = res.body.items;
  expect(item).toMatchObject({ id: placed.id, code: placed.code, status: 'RESERVED' });
  expect(item.number).toBeGreaterThan(0);
  expect(item.contact).toMatchObject({ name: 'Ana', recipientName: null, deliveryAddress: null });
  expect(item).toMatchObject({ paidAt: null, deliveryStatus: 'PENDING' });
  expect(item.lines[0]).toMatchObject({
    ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
    ...{ units: 1, photo: { revision: 3 } },
  });
  expect(res.body.webHold).toEqual({ pairs: 0, orders: 0, limit: 200 });
}

// Un pedido `PAID` de recojo sembrado con SQL en un paso de entrega; devuelve su id.
async function seedStep(over: Partial<DeskOrderSpec>): Promise<string> {
  const spec = deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', ...over });
  return (await seedDeskOrder(db(), spec)).id;
}

async function toPrepareOldestFirst(): Promise<void> {
  const [late, early, middle] = [
    await seedStep({ paidAt: at(60), createdAt: at(0) }),
    await seedStep({ paidAt: at(-60), createdAt: at(1) }),
    await seedStep({ paidAt: at(0), createdAt: at(2) }),
  ];
  await seedStep({ paidAt: at(10), deliveryStatus: 'PREPARED' });
  await seedStep({ status: 'RESERVED' });

  const res = await list('?delivery=pending', tokens.despacho).expect(200);

  expect(idsOf(res.body)).toEqual([early, middle, late]);
  expect(res.body.total).toBe(3);
}

async function stepWithOtherParams(): Promise<void> {
  const prepared = await seedStep({ paidAt: at(0), deliveryStatus: 'PREPARED' });
  const pending = await seedStep({ paidAt: at(1) });

  const ignored = await list('?group=awaiting&delivery=prepared').expect(200);
  const searched = await list('?delivery=prepared&q=Ana&page=1').expect(200);
  const open = await list('?group=attention&delivery=open').expect(200);

  expect(idsOf(ignored.body)).toEqual([prepared]);
  expect(idsOf(searched.body)).toEqual([prepared]);
  expect(idsOf(open.body)).toEqual([prepared, pending]);
}

async function unknownStep(): Promise<void> {
  for (const query of ['sent', '', 'PENDING']) {
    const res = await list(`?delivery=${query}`).expect(422);
    expect(res.body.issues.map((issue: { field: string }) => issue.field)).toEqual(['delivery']);
  }
}

async function paidHomeDelivery(): Promise<void> {
  const address = 'Calle Sucre 123';
  const id = await seedStep({ deliveryMode: 'DELIVERY', deliveryAddress: address, paidAt: at(15) });

  const res = await list('?delivery=pending', tokens.despacho).expect(200);

  const [item] = res.body.items;
  expect(item).toMatchObject({ id, status: 'PAID', deliveryStatus: 'PENDING' });
  expect(item).toMatchObject({ paidAt: at(15).toISOString(), deliveryMode: 'DELIVERY' });
  expect(item.contact).toMatchObject({ name: 'Ana', deliveryAddress: address });
}

// El pago de los pedidos que ya salieron de «por entregar».
const DONE = { paidAt: at(1) };

async function openOldestFirst(): Promise<void> {
  const sent = await seedStep({ deliveryMode: 'TERMINAL', deliveryStatus: 'SENT', paidAt: at(10) });
  const pending = await seedStep({ paidAt: at(30) });
  const prepared = await seedStep({ deliveryStatus: 'PREPARED', paidAt: at(20) });
  await seedStep({ deliveryStatus: 'DELIVERED', paidAt: at(40) });
  await seedStep({ deliveryStatus: 'RETURNED', paidAt: at(50) });

  const res = await list('?delivery=open', tokens.despacho).expect(200);

  expect(idsOf(res.body)).toEqual([sent, prepared, pending]);
  expect(res.body.total).toBe(3);
}

async function closedNewestFirst(): Promise<void> {
  const delivered = await seedStep({ ...DONE, deliveryStatus: 'DELIVERED', deliveredAt: at(120) });
  const returned = await seedStep({ ...DONE, deliveryStatus: 'RETURNED', returnedAt: at(180) });
  await seedStep({ ...DONE, deliveryStatus: 'PREPARED' });

  const res = await list('?delivery=closed').expect(200);

  expect(idsOf(res.body)).toEqual([returned, delivered]);
}

async function deliveredNewestFirst(): Promise<void> {
  const noon = await seedStep({ ...DONE, deliveryStatus: 'DELIVERED', deliveredAt: at(120) });
  const afternoon = await seedStep({ ...DONE, deliveryStatus: 'DELIVERED', deliveredAt: at(360) });
  await seedStep({ ...DONE, deliveryStatus: 'RETURNED', returnedAt: at(400) });

  const res = await list('?delivery=delivered').expect(200);

  expect(idsOf(res.body)).toEqual([afternoon, noon]);
}

async function deliveredTerminalRow(): Promise<void> {
  const id = await seedStep({
    ...{ deliveryMode: 'TERMINAL', deliveryCity: 'Cochabamba', deliveryStatus: 'DELIVERED' },
    ...{ preparedAt: at(100), sentAt: at(200), deliveredAt: at(300), paidAt: at(50) },
  });

  const res = await list('?delivery=delivered').expect(200);

  const [item] = res.body.items;
  expect(item).toMatchObject({ id, deliveryStatus: 'DELIVERED', returnedAt: null });
  expect(item).toMatchObject({ preparedAt: at(100).toISOString(), sentAt: at(200).toISOString() });
  expect(item.deliveredAt).toBe(at(300).toISOString());
  expect(item.contact).toMatchObject({ city: 'Cochabamba' });
  expect(item.contact).not.toHaveProperty('recipientPhone');
}

const due = (amountCents: number, openedAt: Date, kind?: 'RETURN' | 'UNUSED') => ({
  ...{ kind, status: 'DUE' as const, amountCents, openedAt },
});

// `?group=refund`: el pedido con la devolución `DUE` más vieja primero; sin las `DONE` ni las `VOID`.
async function refundGroupOldestFirst(): Promise<void> {
  const returned = await seedStep({
    ...{ paidAt: at(0), deliveryStatus: 'RETURNED', returnedAt: at(300) },
    refunds: [due(28000, at(300), 'RETURN')],
  });
  const cancelled = await seedDeskOrder(
    db(),
    deskOrder({
      ...{ status: 'CANCELLED', createdAt: at(1), attentionReason: 'CANCELLED_WITH_PAYMENT' },
      ...{ paymentClaimedAt: at(2), refunds: [due(28000, at(100), 'UNUSED')] },
    })
  );
  await seedStep({ paidAt: at(3), refunds: [{ ...due(5000, at(50)), status: 'DONE' }] });
  await seedStep({ paidAt: at(4), refunds: [{ ...due(5000, at(60)), status: 'VOID' }] });

  const res = await list('?group=refund').expect(200);

  expect(idsOf(res.body)).toEqual([cancelled.id, returned]);
  expect(res.body.total).toBe(2);
}

// La fila trae `refundDue` y la lista, `refundsDue` y `serverNow`; con Despacho, los dos en null.
async function refundDueAndServerTime(): Promise<void> {
  const id = await seedStep({
    paidAt: at(0),
    refunds: [due(20000, at(10)), due(3000, at(120)), { ...due(9000, at(5)), status: 'DONE' }],
  });
  await seedStep({ paidAt: at(1), refunds: [due(1000, at(20))] });
  const before = Date.now();

  const staff = await list('?group=all').expect(200);
  const dispatch = await list('?group=all', tokens.despacho).expect(200);

  const row = staff.body.items.find((item: { id: string }) => item.id === id);
  expect(row.refundDue).toEqual({ cents: 23000, since: at(10).toISOString() });
  expect(staff.body.refundsDue).toBe(2);
  expect(Date.parse(staff.body.serverNow)).toBeGreaterThanOrEqual(before - 1000);
  expect(dispatch.body.refundsDue).toBeNull();
  expect(dispatch.body.items.map((item: { refundDue: unknown }) => item.refundDue)).toEqual([
    null,
    null,
  ]);
  expect(typeof dispatch.body.serverNow).toBe('string');
}

describe('GET /orders y las devoluciones', () => {
  it('DK «Refund group»: 200 con la devolución DUE más vieja primero', refundGroupOldestFirst);
  it(
    'DK «Row with money due», «Refunds to give back» y la hora del servidor',
    refundDueAndServerTime
  );
});

describe('GET /orders?delivery=', () => {
  it('OD «Orders to prepare, oldest first»: Despacho, del pago más antiguo', toPrepareOldestFirst);
  it('OD «Group is ignored» y «Step and search together»: el paso manda', stepWithOtherParams);
  it('OD «Unknown step»: 422 en delivery', unknownStep);
  it('OD «Open orders»: los tres que faltan entregar, el pagado antes primero', openOldestFirst);
  it('OD «Closed orders»: el cierre más nuevo primero', closedNewestFirst);
  it(
    'OD «Delivered, newest first»: el de las 16:00 antes que el de las 12:00',
    deliveredNewestFirst
  );
  it(
    'OD «Row of a delivered order»: horas, ciudad y sin el teléfono de quien recibe',
    deliveredTerminalRow
  );
  it('OD «Row of a paid home delivery»: pago, paso y dirección', paidHomeDelivery);
});

describe('GET /orders', () => {
  describe('sesión y roles', accessCases);
  describe('grupos', groupCases);
  describe('Despacho', dispatchCases);
  describe('búsqueda', searchCases);
  it('cada ítem trae number, code, contact y líneas descritas', itemShape);
});

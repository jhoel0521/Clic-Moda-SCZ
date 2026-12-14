import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { orderBody, postOrder } from '../support/orders-api.js';
import { bringOrderTo, type ReachableStatus } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';
import { insertDescribedVariant } from './orders-sql.js';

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
  expect(item.contact).toMatchObject({ name: 'Ana', recipientName: null });
  expect(item.lines[0]).toMatchObject({
    ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
    ...{ units: 1, photo: { revision: 3 } },
  });
  expect(res.body.webHold).toEqual({ pairs: 0, orders: 0, limit: 200 });
}

describe('GET /orders', () => {
  describe('sesión y roles', accessCases);
  describe('grupos', groupCases);
  describe('Despacho', dispatchCases);
  describe('búsqueda', searchCases);
  it('cada ítem trae number, code, contact y líneas descritas', itemShape);
});

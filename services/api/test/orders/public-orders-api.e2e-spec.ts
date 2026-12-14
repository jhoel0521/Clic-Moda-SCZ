import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { resetCatalog, seedTokens, startApp } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { drainAll } from '../support/work.js';

let app: INestApplication<App>;
let phoneSequence = 0;

beforeAll(async () => {
  app = await startApp({ env: { WEB_ORDER_LIMIT: '1000' } });
  await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;

// Una variante con SKU conocido y stock; devuelve su SKU.
async function skuWithStock(onHand = 5): Promise<string> {
  const sku = `WEB-${randomUUID().slice(0, 8).toUpperCase()}`;
  const variantId = await insertVariant(db(), { sku, productName: `Producto ${sku}` });
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)', [
    variantId.value,
    onHand,
  ]);
  return sku;
}

// El cuerpo de un pedido web válido; cada caso reemplaza campos con `extra`.
const webBody = (sku: string, extra: object = {}): Record<string, unknown> => ({
  ...{ customer: { phone: newPhone(), name: 'Ana' }, deliveryMode: 'PICKUP' },
  lines: [{ sku, units: 1 }],
  ...extra,
});

const postWeb = (body: object, key: string | null = newKey()) => {
  const req = request(app.getHttpServer()).post('/public/orders');
  if (key !== null) req.set('Idempotency-Key', key);
  return req.send(body);
};

const issuesOf = (res: request.Response): string[] =>
  res.body.issues.map((entry: { field: string }) => entry.field);

async function nothingCreated(): Promise<void> {
  expect(await db().query('SELECT 1 FROM orders')).toHaveLength(0);
  expect(await db().query('SELECT 1 FROM customers')).toHaveLength(0);
}

async function inTransit(): Promise<void> {
  const created = await postWeb(webBody(await skuWithStock())).expect(202);

  expect(created.body).toMatchObject({ status: 'RESERVING', code: expect.any(String) });
}

async function missingKey(): Promise<void> {
  const res = await postWeb(webBody(await skuWithStock()), null).expect(422);

  expect(issuesOf(res)).toEqual(['idempotencyKey']);
  await nothingCreated();
}

async function wrongShape(): Promise<void> {
  await postWeb(webBody('X', { lines: 'texto' })).expect(400);

  await nothingCreated();
}

function shapeCases(): void {
  it('WC «Web order still in transit»: 202 RESERVING con su código', inTransit);
  it('WC «Missing idempotency key»: 422 en idempotencyKey', missingKey);
  it('WC «Body with the wrong shape»: 400 y nada creado', wrongShape);
}

async function missingName(): Promise<void> {
  const sku = await skuWithStock();
  for (const customer of [{ phone: newPhone() }, { phone: newPhone(), name: '   ' }]) {
    const res = await postWeb(webBody(sku, { customer })).expect(422);
    expect(issuesOf(res)).toEqual(['customer.name']);
  }

  await nothingCreated();
}

async function badPhone(): Promise<void> {
  const customer = { phone: '71234567', name: 'Ana' };

  const res = await postWeb(webBody(await skuWithStock(), { customer })).expect(422);

  expect(issuesOf(res)).toEqual(['customer.phone']);
  await nothingCreated();
}

function customerCases(): void {
  it('WC «Missing name»: 422 en customer.name y nada creado', missingName);
  it('WC «Phone not in E.164»: 422 en customer.phone', badPhone);
}

async function unknownSku(): Promise<void> {
  const lines = [
    { sku: await skuWithStock(), units: 1 },
    { sku: 'NO-EXISTE', units: 1 },
  ];

  const res = await postWeb(webBody('X', { lines })).expect(422);

  expect(issuesOf(res)).toEqual(['lines[1].sku']);
  await nothingCreated();
}

async function sameSkuTwice(): Promise<void> {
  const sku = await skuWithStock();
  const lines = [
    { sku: sku.toUpperCase(), units: 1 },
    { sku: sku.toLowerCase(), units: 1 },
  ];

  const res = await postWeb(webBody('X', { lines })).expect(422);

  expect(res.body.issues).toEqual([
    { field: 'lines[1].sku', message: 'Ese producto está repetido' },
  ]);
  await nothingCreated();
}

function skuCases(): void {
  it('WC «Unknown SKU»: 422 en lines[1].sku y la clienta no queda registrada', unknownSku);
  it('WC «Same SKU twice in different case»: 422 en lines[1].sku', sameSkuTwice);
}

async function doubleSubmit(): Promise<void> {
  const [body, key] = [webBody(await skuWithStock()), newKey()];
  const first = await postWeb(body, key).expect(202);
  await drainAll(app);

  const second = await postWeb(body, key).expect(200);

  expect(second.body).toMatchObject({ id: first.body.id, code: first.body.code });
  expect(await db().query('SELECT 1 FROM orders')).toHaveLength(1);
}

async function retryUnpublished(): Promise<void> {
  const [sku, key] = [await skuWithStock(), newKey()];
  const body = webBody(sku);
  const first = await postWeb(body, key).expect(202);
  await drainAll(app);
  await db().query(
    'UPDATE products SET active = false WHERE id = (SELECT product_id FROM product_variants WHERE sku = $1)',
    [sku]
  );

  const retry = await postWeb(body, key).expect(200);

  expect(retry.body.id).toBe(first.body.id);
}

async function otherContent(): Promise<void> {
  const [sku, key] = [await skuWithStock(), newKey()];
  const customer = { phone: newPhone(), name: 'Ana' };
  await postWeb(webBody(sku, { customer }), key).expect(202);
  await drainAll(app);

  const lines = [{ sku, units: 2 }];
  const res = await postWeb(webBody(sku, { customer, lines }), key).expect(409);

  expect(res.body.error).toBe('ORDER_IDEMPOTENCY_CONFLICT');
  expect(await db().query('SELECT 1 FROM orders')).toHaveLength(1);
}

function replayCases(): void {
  it('WC «Double submit»: la segunda da 200 con el mismo id y código', doubleSubmit);
  it('WC «Retry after the product was unpublished»: 200 y no 422', retryUnpublished);
  it('WC «Same key, other content»: 409 ORDER_IDEMPOTENCY_CONFLICT', otherContent);
}

describe('POST /public/orders', () => {
  describe('forma y clave', shapeCases);
  describe('clienta', customerCases);
  describe('SKU', skuCases);
  describe('repetir la clave', replayCases);
});

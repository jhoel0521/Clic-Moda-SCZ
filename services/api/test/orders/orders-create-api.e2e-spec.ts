import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { issueCode, newKey, orderBody, postOrder, unit } from '../support/orders-api.js';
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
const post = (body: object, key: string | null = newKey()) =>
  postOrder(app, tokens.atencion, body, key);
const count = async (sql: string, params: unknown[] = []): Promise<number> =>
  (await db().query(`SELECT count(*)::int AS n ${sql}`, params))[0].n;
const ordersCount = (): Promise<number> => count('FROM orders');
const withCode = (cartCode: string, phone = '+59170000010') => ({
  customer: { phone },
  cartCode,
  deliveryMode: 'PICKUP',
});

async function retrySameKey(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const [body, key] = [orderBody(variantId), 'pedido-0001'];
  const first = await post(body, key).expect(202);
  await drainAll(app);

  const second = await post(body, key).expect(200);

  expect(second.body).toMatchObject({ id: first.body.id, status: 'RESERVED' });
  expect(await ordersCount()).toBe(1);
  expect(await count('FROM stock_reservations WHERE holder_ref = $1', [first.body.id])).toBe(1);
}

async function retryInTransit(): Promise<void> {
  const [body, key] = [orderBody(await stockedVariant(app, 3)), 'pedido-0004'];
  const first = await post(body, key).expect(202);

  const second = await post(body, key).expect(202);

  expect(second.body).toMatchObject({ id: first.body.id, status: 'RESERVING' });
  expect(await ordersCount()).toBe(1);
}

async function retryAfterConsumed(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 3))]);
  const key = 'pedido-0003';
  const first = await post(withCode(code), key).expect(202);

  const second = await post(withCode(code), key).expect(202);

  expect(second.body.id).toBe(first.body.id);
  expect(await ordersCount()).toBe(1);
}

async function sameLinesAnotherOrder(): Promise<void> {
  const [a, b] = [await stockedVariant(app, 3), await stockedVariant(app, 3)];
  const key = 'pedido-0005';
  const first = await post(orderBody(a, { lines: [unit(a), unit(b)] }), key).expect(202);

  const second = await post(orderBody(a, { lines: [unit(b), unit(a)] }), key).expect(202);

  expect(second.body.id).toBe(first.body.id);
  expect(await ordersCount()).toBe(1);
}

async function sameKeyDifferentContent(): Promise<void> {
  const [variantId, other] = [await stockedVariant(app, 3), await stockedVariant(app, 3)];
  const key = 'pedido-0006';
  await post(orderBody(variantId), key).expect(202);
  const changes = [
    { lines: [unit(other)] },
    { customer: { phone: '+59170000099' } },
    { deliveryMode: 'DELIVERY' },
    { ref: 'otro' },
    { recipientName: 'Luis' },
  ];

  for (const change of changes) {
    const res = await post(orderBody(variantId, change), key).expect(409);
    expect(res.body.error).toBe('ORDER_IDEMPOTENCY_CONFLICT');
  }

  expect(await ordersCount()).toBe(1);
}

describe('POST /orders: la clave de idempotencia', () => {
  it('OL «Retry with the same key»: 200 con el mismo pedido RESERVED', retrySameKey);
  it('OL «Retry while the order is still in transit»: 202 y 202', retryInTransit);
  it('OL «Sequential retry after the cart code was consumed»', retryAfterConsumed);
  it('OL «Same lines in another order»: el pedido original', sameLinesAnotherOrder);
  it('OL «Same key, different content»: 409 en cada diferencia', sameKeyDifferentContent);
});

async function sameKeySameCodeAtOnce(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 3))]);
  const [body, key] = [withCode(code), 'pedido-0002'];

  const results = await Promise.all([post(body, key), post(body, key)]);

  expect(results.map((res) => res.status)).toEqual([202, 202]);
  expect(results[1].body.id).toBe(results[0].body.id);
  expect(await ordersCount()).toBe(1);
}

async function unpublishedAfterIssue(): Promise<void> {
  const [a, b] = [await stockedVariant(app, 3), await stockedVariant(app, 3)];
  const code = await issueCode(app, [unit(a), unit(b)]);
  const off =
    'UPDATE products SET active = false WHERE id = (SELECT product_id FROM product_variants WHERE id = $1)';
  await db().query(off, [b]);

  const res = await post(withCode(code)).expect(422);

  expect(res.body.issues.map((entry: { field: string }) => entry.field)).toEqual([
    'cartLines[1].variantId',
  ]);
  expect(await ordersCount()).toBe(0);
  const read = await request(app.getHttpServer())
    .get(`/carts/${code}`)
    .set('Authorization', `Bearer ${tokens.atencion}`);
  expect(read.body).toMatchObject({ status: 'VALID', code });
}

async function customerNotRegistered(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 3))]);
  await post(withCode(code)).expect(202);

  const res = await post(withCode(code, '+59170000088')).expect(409);

  expect(res.body.error).toBe('CART_CODE_CONSUMED');
  expect(await ordersCount()).toBe(1);
  expect(await count('FROM customers WHERE phone = $1', ['+59170000088'])).toBe(0);
}

async function bothRefs(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 3))], 'live-nov');

  const res = await post({ ...withCode(code), ref: 'otro' }).expect(202);

  expect(res.body.ref).toBe('live-nov');
}

describe('POST /orders: con código de carrito', () => {
  it('OL «Same key at the same time with the same cart code»', sameKeySameCodeAtOnce);
  it('OL «Variant unpublished after the cart was issued»: 422 en cartLines', unpublishedAfterIssue);
  it('OL «Customer not registered when the cart code is refused»', customerNotRegistered);
  it('OL «Both refs»: manda el del carrito', bothRefs);
});

async function consumedRejected(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 3))]);
  await post(withCode(code)).expect(202);

  const res = await post(withCode(code, '+59170000077')).expect(409);

  expect(res.body).toMatchObject({ statusCode: 409, error: 'CART_CODE_CONSUMED' });
  expect(await ordersCount()).toBe(1);
}

async function twoOrdersAtOnce(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 3))]);

  const results = await Promise.all([post(withCode(code)), post(withCode(code, '+59170000066'))]);

  expect(results.map((res) => res.status).sort()).toEqual([202, 409]);
  const refused = results.find((res) => res.status === 409);
  expect(refused?.body.error).toBe('CART_CODE_CONSUMED');
  expect(await ordersCount()).toBe(1);
}

async function expiredOnCreate(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 3))]);
  const past = "UPDATE carts SET expires_at = now() - interval '1 second' WHERE code = $1";
  await db().query(past, [code]);

  const res = await post(withCode(code)).expect(409);

  expect(res.body.error).toBe('CART_CODE_EXPIRED');
  expect(await ordersCount()).toBe(0);
}

async function unknownOnCreate(): Promise<void> {
  const res = await post(withCode('ZZZZZZZZ')).expect(409);

  expect(res.body.error).toBe('CART_CODE_NOT_FOUND');
  expect(await ordersCount()).toBe(0);
}

async function spentByRejected(): Promise<void> {
  const code = await issueCode(app, [unit(await stockedVariant(app, 0))]);
  const created = await post(withCode(code)).expect(202);
  await drainAll(app);

  const read = await request(app.getHttpServer())
    .get(`/carts/${code}`)
    .set('Authorization', `Bearer ${tokens.atencion}`);

  expect(read.body).toEqual({ status: 'CONSUMED', orderId: created.body.id });
  const [row] = await db().query('SELECT status FROM orders WHERE id = $1', [created.body.id]);
  expect(row.status).toBe('REJECTED');
  const again = await post(withCode(code, '+59170000055')).expect(409);
  expect(again.body.error).toBe('CART_CODE_CONSUMED');
}

describe('POST /orders: el código del carrito se gasta una vez', () => {
  it('CC «Consumed code rejected»: 409 CART_CODE_CONSUMED', consumedRejected);
  it('CC «Two orders with the same code at once»: uno se crea y otro 409', twoOrdersAtOnce);
  it('CC «Expired code (al crear)»: 409 CART_CODE_EXPIRED', expiredOnCreate);
  it('CC «Unknown code on create»: 409 CART_CODE_NOT_FOUND', unknownOnCreate);
  it('CC «Code spent by a rejected order»: queda CONSUMED', spentByRejected);
});

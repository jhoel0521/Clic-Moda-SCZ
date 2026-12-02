import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { IssueCartUseCase } from '../../src/orders/application/use-cases/issue-cart.use-case.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { placeTestOrder } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ env: { CART_ISSUE_LIMIT: '1000' } });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const read = (code: string, token: string = tokens.atencion) =>
  request(app.getHttpServer()).get(`/carts/${code}`).set('Authorization', `Bearer ${token}`);

async function issueCart(lines: { variantId: string; units: number }[], ref?: string) {
  const { code } = await app.get(IssueCartUseCase).execute({ lines, ref: ref ?? null });
  return code;
}

async function orderWithCode(cartCode: string): Promise<string> {
  const { order } = await app.get(PlaceOrderUseCase).execute({
    ...{ source: 'STAFF', customer: { phone: '+59170000002', name: null }, cartCode },
    ...{ lines: null, deliveryMode: 'PICKUP', ref: null, recipientName: null, createdBy: null },
    idempotencyKey: `clave-${randomUUID()}`,
  });
  return order.id;
}

async function readTwice(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const code = await issueCart([{ variantId, units: 2 }]);

  const first = await read(code).expect(200);
  const second = await read(code).expect(200);

  expect(first.body.status).toBe('VALID');
  expect(second.body.lines).toEqual(first.body.lines);
  const orderId = await orderWithCode(code);
  const [row] = await db().query('SELECT units FROM order_lines WHERE order_id = $1', [orderId]);
  expect(row.units).toBe(2);
}

async function lineDetails(): Promise<void> {
  const variantId = await stockedVariant(app, 1);
  const set = 'UPDATE product_variants SET price_cents = 35000, color = $2 WHERE id = $1';
  await db().query(set, [variantId, 'Negro']);
  const code = await issueCart([{ variantId, units: 2 }], 'live-nov');

  const { body } = await read(code).expect(200);

  const info =
    'SELECT v.sku, v.size, p.name FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = $1';
  const [row] = await db().query(info, [variantId]);
  expect(body).toMatchObject({ status: 'VALID', code, ref: 'live-nov', totalCents: 70000 });
  expect(typeof body.expiresAt).toBe('string');
  expect(body.lines).toEqual([
    {
      ...{ variantId, productName: row.name, size: row.size, color: 'Negro', sku: row.sku },
      ...{ units: 2, priceCents: 35000, subtotalCents: 70000, available: 1, enough: false },
    },
  ]);
}

async function availabilityChanges(): Promise<void> {
  const variantId = await stockedVariant(app, 1);
  const code = await issueCart([{ variantId, units: 1 }]);

  const before = await read(code).expect(200);
  await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await drainAll(app);
  const after = await read(code).expect(200);

  expect(before.body.lines[0]).toMatchObject({ available: 1, enough: true });
  expect(after.body.lines[0]).toMatchObject({ available: 0, enough: false });
}

async function alteredPrice(): Promise<void> {
  const variantId = await stockedVariant(app, 1);
  const issued = await request(app.getHttpServer())
    .post('/public/carts')
    .send({ lines: [{ variantId, units: 1, price: 1 }] })
    .expect(201);

  const { body } = await read(issued.body.code).expect(200);

  expect(body.lines[0]).toMatchObject({ priceCents: 10000, subtotalCents: 10000 });
}

async function unknownCode(): Promise<void> {
  const { body } = await read('ZZZZZZZZ').expect(200);

  expect(body).toEqual({ status: 'NOT_FOUND' });
}

async function consumedCode(): Promise<void> {
  const code = await issueCart([{ variantId: await stockedVariant(app, 2), units: 1 }]);
  const orderId = await orderWithCode(code);

  const { body } = await read(code).expect(200);

  expect(body).toEqual({ status: 'CONSUMED', orderId });
}

async function expiredCode(): Promise<void> {
  const code = await issueCart([{ variantId: await stockedVariant(app, 2), units: 1 }]);
  const past = "UPDATE carts SET expires_at = now() - interval '1 second' WHERE code = $1";
  await db().query(past, [code]);

  const { body } = await read(code).expect(200);

  expect(body).toEqual({ status: 'EXPIRED' });
}

async function ambiguousLetters(): Promise<void> {
  const variantId = await stockedVariant(app, 2);
  const insert = `INSERT INTO carts (code, lines, expires_at) VALUES ('0A1B2C3D', $1::jsonb, now() + interval '1 hour')`;
  await db().query(insert, [JSON.stringify([{ variantId, units: 1 }])]);

  for (const typed of ['0a1b2c3d', 'oa1b2c3d', '0aib2c3d', '0alb2c3d', 'OAIB2C3D']) {
    const { body } = await read(typed).expect(200);
    expect(body).toMatchObject({ status: 'VALID', code: '0A1B2C3D' });
  }
}

describe('GET /carts/:code', () => {
  it('CC «Read twice before reserving»: dos lecturas y después el pedido', readTwice);
  it('CC «Line details»: nombre, talla, color, SKU, precio y que no alcanza', lineDetails);
  it('CC «Availability changes between reads»: de alcanza a no alcanza', availabilityChanges);
  it('CC «Altered price ignored»: la línea muestra el precio real', alteredPrice);
  it('CC «Unknown code»: 200 con NOT_FOUND', unknownCode);
  it('CC «Consumed code tells its order»: 200 con CONSUMED y el pedido', consumedCode);
  it('CC «Expired code (al leer)»: 200 con EXPIRED', expiredCode);
  it('CC «Ambiguous letters»: minúsculas, O, I y L encuentran el carrito', ambiguousLetters);

  it('CC «Dispatch cannot read a code»: 403', async () => {
    await read('0A1B2C3D', tokens.despacho).expect(403);
  });

  it('CC «Reading a code without a session»: 401', async () => {
    await request(app.getHttpServer()).get('/carts/0A1B2C3D').expect(401);
  });
});

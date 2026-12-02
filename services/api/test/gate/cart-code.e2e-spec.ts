import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey, postOrder } from '../support/orders-api.js';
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
const withCode = (cartCode: string, phone = '+59170000401') => ({
  customer: { phone },
  cartCode,
  deliveryMode: 'PICKUP',
});

// POST /public/carts con las líneas dadas; devuelve el código emitido.
async function issue(lines: object[]): Promise<string> {
  const res = await request(app.getHttpServer()).post('/public/carts').send({ lines }).expect(201);
  return res.body.code;
}

const read = (code: string) => call(app, 'get', `/carts/${code}`, tokens.atencion);
const place = (code: string) => postOrder(app, tokens.atencion, withCode(code), newKey());

const orderLines = async (orderId: string): Promise<Record<string, unknown>[]> =>
  db().query(
    'SELECT variant_id, units, price_cents FROM order_lines WHERE order_id = $1 ORDER BY line_no',
    [orderId]
  );

async function readTwice(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const code = await issue([{ variantId, units: 2 }]);

  const first = await read(code).expect(200);
  const second = await read(code).expect(200);
  const created = await place(code);
  await drainAll(app);

  expect(first.body.status).toBe('VALID');
  expect(second.body.lines).toEqual(first.body.lines);
  const lines = await orderLines(created.body.id);
  expect(lines).toEqual([{ variant_id: variantId, units: 2, price_cents: 10000 }]);
  expect(first.body.lines.map((line: { variantId: string }) => line.variantId)).toEqual([
    variantId,
  ]);
}

async function consumedRejected(): Promise<void> {
  const code = await issue([{ variantId: await stockedVariant(app, 3), units: 1 }]);
  await place(code).expect(202);
  await drainAll(app);

  const second = await postOrder(app, tokens.atencion, withCode(code, '+59170000402'), newKey());

  expect(second.status).toBe(409);
  expect(second.body.error).toBe('CART_CODE_CONSUMED');
  expect((await db().query('SELECT count(*)::int AS n FROM orders'))[0].n).toBe(1);
}

async function alteredPrice(): Promise<void> {
  const variantId = await stockedVariant(app, 3);
  const code = await issue([{ variantId, units: 1, price: 100 }]);

  const shown = await read(code).expect(200);
  const created = await place(code);
  await drainAll(app);

  const [{ price_cents }] = await db().query(
    'SELECT price_cents FROM product_variants WHERE id = $1',
    [variantId]
  );
  expect(price_cents).toBe(10000);
  expect(shown.body.lines[0].priceCents).toBe(price_cents);
  expect((await orderLines(created.body.id))[0]).toMatchObject({ price_cents });
}

function cartCodeCases(): void {
  it('CC «Read twice before reserving»: dos lecturas y el pedido con esas líneas', readTwice);
  it('CC «Consumed code rejected»: un segundo pedido con el código da 409', consumedRejected);
  it('CC «Altered price ignored»: el precio real manda en la lectura y en el pedido', alteredPrice);
}

describe('Puerta: el código del carrito', cartCodeCases);

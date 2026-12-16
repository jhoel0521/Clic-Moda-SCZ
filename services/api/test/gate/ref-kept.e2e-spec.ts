import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey, postOrder } from '../support/orders-api.js';
import { drainAll, stockedVariant } from '../support/work.js';

const REFS = 'abcdefghij'.split('').map((letter) => `live-${letter}`);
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

// Emite un carrito con `ref` por HTTP y crea con su código un pedido de Atención; devuelve el cuerpo.
async function orderFromCart(ref: string, index: number, variantId: string) {
  const lines = [{ variantId, units: 1 }];
  const issued = await request(app.getHttpServer()).post('/public/carts').send({ lines, ref });
  expect(issued.status).toBe(201);
  const customer = { phone: `+5917060${String(index).padStart(4, '0')}` };
  const body = { customer, cartCode: issued.body.code, deliveryMode: 'PICKUP' };
  const created = await postOrder(app, tokens.atencion, body, newKey());
  expect(created.status).toBe(202);
  return created.body;
}

async function refKept(): Promise<void> {
  const variantId = await stockedVariant(app, 20);
  const orders = [];
  for (const [index, ref] of REFS.entries())
    orders.push(await orderFromCart(ref, index, variantId));
  await drainAll(app);

  expect(orders.map((order) => order.ref)).toEqual(REFS);
  const sql = `SELECT count(*)::int AS n FROM orders o JOIN carts c ON c.order_id = o.id
               WHERE o.ref = c.ref`;
  expect((await app.get(DataSource).query(sql))[0].n).toBe(10);
  const total = 'SELECT count(*)::int AS n FROM orders';
  expect((await app.get(DataSource).query(total))[0].n).toBe(10);
}

function refCases(): void {
  it('OL «Ref from the cart»: los 10 pedidos conservan el ref de su carrito', refKept);
}

describe('Puerta: el ref del carrito', refCases);

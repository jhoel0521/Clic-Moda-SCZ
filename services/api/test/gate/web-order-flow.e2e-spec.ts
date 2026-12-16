import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { insertDescribedVariant } from '../orders/orders-sql.js';
import { drainAll } from '../support/work.js';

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

const SANDALIA = {
  ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
  photos: [{ position: 0, alt: 'Sandalia Mia beige', revision: 3, published: true }],
};

// El SKU de «Sandalia Mia» con foto y con stock.
async function sandaliaSku(): Promise<string> {
  const db = app.get(DataSource);
  const variantId = await insertDescribedVariant(db, SANDALIA);
  await db.query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 5)', [variantId]);
  const rows: { sku: string }[] = await db.query('SELECT sku FROM product_variants WHERE id = $1', [
    variantId,
  ]);
  return rows[0]?.sku ?? '';
}

// Ana pide 1 par por la tienda y la API lo reserva; devuelve su id y su código.
async function anaOrders(): Promise<{ id: string; code: string }> {
  const created = await request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', newKey())
    .send({
      customer: { phone: '+59171234567', name: 'Ana' },
      deliveryMode: 'PICKUP',
      lines: [{ sku: await sandaliaSku(), units: 1 }],
    })
    .expect(202);
  await drainAll(app);
  return created.body;
}

const publicView = (id: string) => request(app.getHttpServer()).get(`/public/orders/${id}`);
const desk = (query = '', token: string = tokens.atencion) =>
  call(app, 'get', `/orders${query}`, token).expect(200);
const idsOf = (body: { items: { id: string }[] }): string[] => body.items.map((item) => item.id);

async function reservedView(id: string): Promise<void> {
  const res = await publicView(id).expect(200);

  expect(res.body.status).toBe('RESERVED');
  expect(res.body.expiresAt).toEqual(expect.any(String));
  expect(res.body.lines[0]).toMatchObject({ productName: 'Sandalia Mia', units: 1 });
}

async function attentionFinds(order: { id: string; code: string }): Promise<void> {
  const plain = await desk();
  expect(idsOf(plain.body)).toEqual([order.id]);
  expect(plain.body.webHold).toMatchObject({ pairs: 1 });
  const loose = order.code.toLowerCase().replace('-', '');
  for (const q of [loose, 'sandalia', '34567']) {
    expect(idsOf((await desk(`?q=${q}`)).body)).toEqual([order.id]);
  }
}

async function payAndDispatch(id: string): Promise<void> {
  await call(app, 'post', `/orders/${id}/confirm-payment`, tokens.atencion);
  await drainAll(app);

  const staff = await call(app, 'get', `/orders/${id}`, tokens.atencion).expect(200);
  const dispatch = await desk('', tokens.despacho);

  expect(staff.body.status).toBe('PAID');
  expect(idsOf(dispatch.body)).toEqual([id]);
  const paid = await publicView(id).expect(200);
  expect(paid.body).toMatchObject({ status: 'PAID', expiresAt: null });
}

async function fullSale(): Promise<void> {
  const order = await anaOrders();

  await reservedView(order.id);
  await attentionFinds(order);
  await payAndDispatch(order.id);
}

describe('recorrido de venta web en la API', () => {
  it('WC «Paid order» y OL «Staff can act on a web order»: de la tienda a Despacho', fullSale);
});

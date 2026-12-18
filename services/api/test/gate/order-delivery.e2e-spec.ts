import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { insertDescribedVariant } from '../orders/orders-sql.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { drainAll } from '../support/work.js';

const ADDRESS = 'Calle Sucre 123, Equipetrol';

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

// Ana pide 1 par a domicilio por la tienda; Atención confirma el pago y la cola lo deja `PAID`.
async function paidHomeOrder(): Promise<string> {
  const created = await request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', newKey())
    .send({
      customer: { phone: '+59171234567', name: 'Ana' },
      deliveryMode: 'DELIVERY',
      lines: [{ sku: await sandaliaSku(), units: 1 }],
    })
    .expect(202);
  await drainAll(app);
  await call(app, 'post', `/orders/${created.body.id}/confirm-payment`, tokens.atencion);
  await drainAll(app);
  return created.body.id;
}

const desk = (step: string) =>
  call(app, 'get', `/orders?delivery=${step}`, tokens.despacho).expect(200);
const idsOf = (res: request.Response): string[] =>
  res.body.items.map((item: { id: string }) => item.id);

async function listsHold(id: string, expected: Record<string, string[]>): Promise<void> {
  for (const [step, ids] of Object.entries(expected)) {
    expect(idsOf(await desk(step))).toEqual(ids.map((entry) => (entry === 'ID' ? id : entry)));
  }
}

// Todas las claves de un valor JSON, también las de objetos y listas anidados.
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
}

async function publicNeverHasTheAddress(id: string): Promise<void> {
  const res = await request(app.getHttpServer()).get(`/public/orders/${id}`).expect(200);
  const events = await app.get(DataSource).query('SELECT payload FROM domain_events');

  expect(res.body).toMatchObject({ status: 'PAID', deliveryStatus: 'DELIVERED' });
  expect(keysOf(res.body)).not.toContain('deliveryAddress');
  expect(JSON.stringify(res.body)).not.toContain(ADDRESS);
  expect(JSON.stringify(events)).not.toContain(ADDRESS);
}

async function fullDelivery(): Promise<void> {
  const id = await paidHomeOrder();
  const advance = (path: string) => call(app, 'post', `/orders/${id}/${path}`, tokens.despacho);
  await listsHold(id, { pending: ['ID'], prepared: [], open: ['ID'], delivered: [], closed: [] });

  const refused = await advance('prepared').expect(409);
  expect(refused.body).toMatchObject({ statusCode: 409, error: 'DELIVERY_ADDRESS_MISSING' });
  const body = { deliveryMode: 'DELIVERY', address: ADDRESS };
  await call(app, 'put', `/orders/${id}/delivery`, tokens.despacho, body).expect(200);
  await advance('prepared').expect(200);
  await listsHold(id, { pending: [], prepared: ['ID'], open: ['ID'], delivered: [], closed: [] });

  await advance('delivered').expect(409);
  await advance('sent').expect(200);
  await listsHold(id, { pending: [], prepared: [], open: ['ID'], delivered: [], closed: [] });

  await advance('delivered').expect(200);
  await listsHold(id, { pending: [], prepared: [], open: [], delivered: ['ID'], closed: ['ID'] });
  await publicNeverHasTheAddress(id);
}

describe('recorrido de entrega en la API', () => {
  it(
    'DL «Home delivery goes through the road» y WC «Delivery step»: de «por preparar» a «entregado» pasando por «salió»',
    fullDelivery
  );
});

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { resetCatalog, startApp } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { drainAll } from '../support/work.js';

let app: INestApplication<App>;
let phoneSequence = 0;

beforeAll(async () => {
  app = await startApp({ env: { WEB_ORDER_LIMIT: '1000' } });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;
const count = async (sql: string, params: unknown[] = []): Promise<number> =>
  (await db().query(`SELECT count(*)::int AS n ${sql}`, params))[0].n;

// Una variante con SKU conocido y `onHand` unidades; devuelve su SKU y su id.
async function stockedSku(onHand: number): Promise<{ sku: string; variantId: string }> {
  const sku = `WEB-${randomUUID().slice(0, 8).toUpperCase()}`;
  const variantId = (await insertVariant(db(), { sku, productName: `Producto ${sku}` })).value;
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)', [
    variantId,
    onHand,
  ]);
  return { sku, variantId };
}

// Un pedido web de 1 par; sin teléfono usa uno nuevo. Devuelve la petición lista para esperar.
const postWeb = (sku: string, phone: string = newPhone()) =>
  request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', newKey())
    .send({
      customer: { phone, name: 'Ana' },
      deliveryMode: 'PICKUP',
      lines: [{ sku, units: 1 }],
    });

async function lastPair(): Promise<void> {
  const { sku, variantId } = await stockedSku(1);

  const responses = await Promise.all([postWeb(sku), postWeb(sku)]);
  await drainAll(app);

  expect(responses.map((res) => res.status)).toEqual([202, 202]);
  const statuses: { status: string }[] = await db().query(
    'SELECT status FROM orders ORDER BY status'
  );
  expect(statuses.map((row) => row.status)).toEqual(['REJECTED', 'RESERVED']);
  const level = 'SELECT reserved FROM stock_levels WHERE variant_id = $1';
  expect((await db().query(level, [variantId]))[0].reserved).toBe(1);
  const active = "FROM stock_reservations WHERE variant_id = $1 AND status = 'ACTIVE'";
  expect(await count(active, [variantId])).toBe(1);
}

async function thirdPair(): Promise<void> {
  const { sku } = await stockedSku(5);
  const phone = newPhone();

  const responses = await Promise.all([
    postWeb(sku, phone),
    postWeb(sku, phone),
    postWeb(sku, phone),
  ]);

  const statuses = responses.map((res) => res.status).sort();
  expect(statuses).toEqual([202, 202, 409]);
  const refused = responses.find((res) => res.status === 409);
  expect(refused?.body.error).toBe('PAIR_LIMIT_EXCEEDED');
  expect(await count('FROM orders')).toBe(2);
}

describe('POST /public/orders en paralelo', () => {
  it('dos pedidos web por el último par: uno RESERVED y otro REJECTED', lastPair);
  it('OL «Third simultaneous pair from the same phone at the shop»: 202, 202 y 409', thirdPair);
});

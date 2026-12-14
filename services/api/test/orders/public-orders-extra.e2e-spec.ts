import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { resetCatalog, startApp } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { drainAll } from '../support/work.js';

// La app del bloque que corre; cada `describe` la arranca y la cierra.
let app: INestApplication<App>;
let phoneSequence = 0;
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;

// Una variante con SKU conocido y `onHand` en mano; devuelve su id y su SKU.
async function variantWithStock(
  app: INestApplication<App>,
  onHand = 5
): Promise<{ id: string; sku: string }> {
  const sku = `WEB-${randomUUID().slice(0, 8).toUpperCase()}`;
  const db = app.get(DataSource);
  const id = (await insertVariant(db, { sku, productName: `Producto ${sku}` })).value;
  await db.query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)', [id, onHand]);
  return { id, sku };
}

interface WebOptions {
  units?: number;
  key?: string;
  phone?: string;
  ref?: string;
}

// POST /public/orders de un SKU; sin `X-Forwarded-For` (cupo «sin IP» de 200).
function postWeb(app: INestApplication<App>, sku: string, options: WebOptions = {}) {
  const body = {
    customer: { phone: options.phone ?? newPhone(), name: 'Ana' },
    lines: [{ sku, units: options.units ?? 1 }],
    deliveryMode: 'PICKUP',
    ...(options.ref === undefined ? {} : { ref: options.ref }),
  };
  return request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', options.key ?? newKey())
    .send(body);
}

const rowsOf = (app: INestApplication<App>, sql: string, params: unknown[] = []) =>
  app.get(DataSource).query(sql, params) as Promise<Record<string, unknown>[]>;

const LIVE_ENV = {
  ...{ ORDER_SETTLE_WAIT_MS: '5000', STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on' },
  WEB_ORDER_LIMIT: '1000',
};

async function reserved(): Promise<void> {
  const { sku } = await variantWithStock(app);

  const res = await postWeb(app, sku).expect(201);

  expect(res.body).toMatchObject({ status: 'RESERVED', code: expect.any(String) });
  expect(res.body.lines[0]).toMatchObject({ sku, productName: `Producto ${sku}`, units: 1 });
  expect(typeof res.body.expiresAt).toBe('string');
  const [order] = await rowsOf(app, 'SELECT source, created_by FROM orders');
  expect(order).toEqual({ source: 'WEB', created_by: null });
  expect(await rowsOf(app, 'SELECT status FROM stock_reservations')).toEqual([
    { status: 'ACTIVE' },
  ]);
}

async function withoutStock(): Promise<void> {
  const { sku } = await variantWithStock(app, 0);

  const res = await postWeb(app, sku).expect(201);

  expect(res.body.status).toBe('REJECTED');
  const held = await rowsOf(
    app,
    "SELECT 1 FROM stock_reservations WHERE status IN ('ACTIVE', 'FROZEN')"
  );
  expect(held).toEqual([]);
}

async function noCreator(): Promise<void> {
  const { sku } = await variantWithStock(app);
  await postWeb(app, sku).expect(201);

  const rows = await rowsOf(app, 'SELECT source, created_by FROM orders');

  expect(rows).toEqual([{ source: 'WEB', created_by: null }]);
}

async function publicResponse(): Promise<void> {
  await rowsOf(app, "SELECT setval(pg_get_serial_sequence('orders','number'), 9999)");
  const { sku } = await variantWithStock(app);

  const res = await postWeb(app, sku).expect(201);

  expect(res.body.code).toBe('B-0001');
  expect(Object.keys(res.body)).not.toContain('number');
}

async function referenceReaches(): Promise<void> {
  const { sku } = await variantWithStock(app);

  await postWeb(app, sku, { ref: 'live-nov' }).expect(201);

  expect(await rowsOf(app, 'SELECT ref FROM orders')).toEqual([{ ref: 'live-nov' }]);
}

function liveCases(): void {
  it('WC «Web order reserved»: 201 RESERVED con código, línea y vencimiento', reserved);
  it('WC «Web order without stock»: 201 REJECTED y ninguna reserva retenida', withoutStock);
  it('OL «Web order has no creator»: origen WEB y created_by nulo', noCreator);
  it('OC «Public response»: el código es B-0001 y no hay clave number', publicResponse);
  it('SPI «Reference reaches the web order»: el pedido guarda ref live-nov', referenceReaches);
}

// Arranca una app por bloque y limpia el catálogo antes de cada caso.
function useApp(env: Record<string, string>): void {
  beforeAll(async () => {
    app = await startApp({ env });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetCatalog(app);
  });
}

describe('Pedido web con la cola y el despachador encendidos', () => {
  useApp(LIVE_ENV);
  liveCases();
});

// Un pedido web de `units` pares que queda `RESERVED` (la cola y el despachador están apagados).
async function reservedWeb(
  units: number,
  options: WebOptions = {}
): Promise<{ id: string; sku: string }> {
  const { sku } = await variantWithStock(app, 10);
  const res = await postWeb(app, sku, { ...options, units }).expect(202);
  await drainAll(app);
  return { id: res.body.id, sku };
}

const orderCount = async (): Promise<number> =>
  (await rowsOf(app, 'SELECT count(*)::int AS n FROM orders'))[0]?.n as number;

async function limitReached(): Promise<void> {
  await reservedWeb(2);
  await reservedWeb(2);
  const reservations = (await rowsOf(app, 'SELECT 1 FROM stock_reservations')).length;
  const { sku } = await variantWithStock(app);

  const res = await postWeb(app, sku).expect(409);

  expect(res.body.error).toBe('WEB_HOLD_LIMIT_REACHED');
  expect(await orderCount()).toBe(2);
  expect(await rowsOf(app, 'SELECT 1 FROM stock_reservations')).toHaveLength(reservations);
}

async function otherOrdersDoNotCount(): Promise<void> {
  const paid = await reservedWeb(2);
  await bringOrderTo(app, paid.id, 'PAID');
  const { id } = await variantWithStock(app, 10);
  const staff = await placeTestOrder(app, { lines: [{ variantId: id, units: 2 }] });
  await bringOrderTo(app, staff, 'RESERVED');
  await reservedWeb(2);
  const { sku } = await variantWithStock(app, 10);

  await postWeb(app, sku, { units: 2 }).expect(202);

  expect(await orderCount()).toBe(4);
}

async function retryWhileFull(): Promise<void> {
  const options = { key: newKey(), phone: newPhone() };
  const first = await reservedWeb(2, options);
  await reservedWeb(2);

  const full = await postWeb(app, (await variantWithStock(app)).sku).expect(409);
  const retry = await postWeb(app, first.sku, { ...options, units: 2 }).expect(200);

  expect(full.body.error).toBe('WEB_HOLD_LIMIT_REACHED');
  expect(retry.body.id).toBe(first.id);
}

function limitCases(): void {
  it('WC «Global limit reached»: 409 WEB_HOLD_LIMIT_REACHED y nada se crea', limitReached);
  it('WC «Other orders do not count»: WEB PAID y STAFF no suman', otherOrdersDoNotCount);
  it('WC «Retry while the limit is full»: repetir la clave da 200', retryWhileFull);
}

describe('Tope global de la web por HTTP', () => {
  useApp({ WEB_HOLD_PAIRS_LIMIT: '4', WEB_ORDER_LIMIT: '1000' });
  limitCases();
});

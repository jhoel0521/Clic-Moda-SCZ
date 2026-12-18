import { randomUUID } from 'node:crypto';
import http, { type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AdvanceDeliveryUseCase } from '../../src/orders/application/use-cases/advance-delivery.use-case.js';
import { GetOrderUseCase } from '../../src/orders/application/use-cases/get-order.use-case.js';
import {
  LIVE_CHANGES,
  type LiveChangesPort,
} from '../../src/shared/application/live/live-changes.port.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';
import { seedAccountOrder } from './orders-sql.js';

// Conexiones reales: la API escucha en un puerto libre y se lee el texto crudo de cada flujo.
let app: INestApplication<App>;
let base: string;
const opened: Live[] = [];

beforeAll(async () => {
  app = await startApp({ env: { TRUST_PROXY: 'loopback' } });
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${((app.getHttpServer() as unknown as http.Server).address() as AddressInfo).port}`;
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

// Se cierran todas las conexiones antes de `app.close()` y entre un caso y otro.
afterEach(() => {
  for (const live of opened.splice(0)) live.close();
});

interface Live {
  status: number;
  headers: IncomingHttpHeaders;
  text(): string;
  // Resuelve cuando el servidor terminó la respuesta (una respuesta de error termina enseguida).
  ended: Promise<void>;
  close(): void;
}

function openLive(path: string, headers: Record<string, string> = {}): Promise<Live> {
  return new Promise<Live>((resolve, reject) => {
    const request = http.get(`${base}${path}`, { headers }, (res) => {
      let text = '';
      const ended = new Promise<void>((done) => res.on('end', done).on('close', done));
      res.setEncoding('utf8').on('data', (chunk: string) => (text += chunk));
      const live = { status: res.statusCode ?? 0, headers: res.headers, ended, text: () => text };
      const connection = { ...live, close: () => request.destroy() };
      opened.push(connection);
      resolve(connection);
    });
    request.on('error', reject);
  });
}

async function until(done: () => boolean, ms = 3000): Promise<void> {
  const limit = Date.now() + ms;
  while (!done()) {
    if (Date.now() > limit) throw new Error('No llegó a tiempo lo que se esperaba');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const count = (live: Live, type: string): number =>
  live.text().split(`event: ${type}\n`).length - 1;

const db = (): DataSource => app.get(DataSource);
const live = (): LiveChangesPort => app.get<LiveChangesPort>(LIVE_CHANGES);
const readOrder = (orderId: string) =>
  app.get(GetOrderUseCase).execute({ orderId, onlyPaid: false });

// Un pedido sembrado con SQL: pagado y por preparar, web si no se dice otro origen.
const seeded = (source: 'WEB' | 'STAFF' = 'WEB') =>
  seedAccountOrder(db(), { accountId: null, status: 'PAID', source });

const prepare = (orderId: string) =>
  app
    .get(AdvanceDeliveryUseCase)
    .execute({ orderId, step: 'PREPARED', by: randomUUID(), onlyPaid: false });

const liveOf = (code: string, headers: Record<string, string> = {}) =>
  openLive(`/public/orders/${code}/live`, headers);

async function watchByLinkCode(): Promise<void> {
  const order = await seeded();

  const connection = await liveOf(order.linkCode);
  await until(() => count(connection, 'ready') === 1);

  expect(connection.status).toBe(200);
  expect(connection.headers['content-type']).toContain('text/event-stream');
  expect(connection.headers['cache-control']).toContain('no-store');
  expect(connection.text()).toMatch(/^\n?event: ready\n(?:id: \d+\n)?data: \n\n/);
}

async function cannotBeWatched(): Promise<void> {
  const staff = await seeded('STAFF');

  for (const id of [staff.id, randomUUID(), 'abc']) {
    const connection = await liveOf(id);
    await connection.ended;
    expect(connection.status).toBe(404);
    expect(JSON.parse(connection.text())).toMatchObject({ error: 'ORDER_NOT_FOUND' });
  }

  for (let seat = 1; seat <= 10; seat++) live().watch(`order:${staff.id}`, null, () => undefined);
}

async function changeRightAfterOpening(): Promise<void> {
  const order = await seeded();
  const connection = await liveOf(order.linkCode);
  await until(() => count(connection, 'ready') === 1);

  await prepare(order.id);

  await until(() => count(connection, 'changed') === 1, 2000);
}

describe('GET /public/orders/:id/live', () => {
  it('LU «Watch by link code»: 200 con ready, no-store y la línea data:', watchByLinkCode);
  it('LU «Order that cannot be watched»: 404 JSON y sin lugar ocupado', cannotBeWatched);
  it('LU «Change right after opening»: llega el aviso', changeRightAfterOpening);
});

// Un pedido WEB que pasa por sus estados con los casos de uso; devuelve su id y su código de enlace.
async function webOrder(): Promise<{ id: string; linkCode: string }> {
  const variantId = await stockedVariant(app, 5);
  const id = await placeTestOrder(app, { lines: [{ variantId, units: 1 }], source: 'WEB' });
  await bringOrderTo(app, id, 'RESERVED');
  const rows: { link_code: string }[] = await db().query(
    'SELECT link_code FROM orders WHERE id = $1',
    [id]
  );
  return { id, linkCode: rows[0]?.link_code as string };
}

const BLOCK = /^event: (ready|changed|ping)\n(?:id: \d+\n)?data: \n$/;

async function contentOfTheNotice(): Promise<void> {
  const order = await webOrder();
  const connection = await liveOf(order.linkCode);
  await until(() => count(connection, 'ready') === 1);

  await bringOrderTo(app, order.id, 'PAID');
  await prepare(order.id);
  await app
    .get(AdvanceDeliveryUseCase)
    .execute({ orderId: order.id, step: 'DELIVERED', by: randomUUID(), onlyPaid: false });
  await until(() => count(connection, 'changed') >= 3);

  const blocks = connection.text().split('\n\n').filter(Boolean);
  expect(blocks.every((block) => BLOCK.test(`${block.replace(/^\n/, '')}\n`))).toBe(true);
  const result = await readOrder(order.id);
  const secrets = [order.id, order.linkCode, result.code, result.status, 'DELIVERED', 'PAID'];
  for (const secret of [...secrets, String(result.totalCents), '59170000001']) {
    expect(connection.text()).not.toContain(secret);
  }
}

describe('GET /public/orders/:id/live: contenido', () => {
  it('LU «Content of the notice»: solo ready, changed y ping, todos con data:', contentOfTheNotice);
});

async function tooManyOfOneOrder(): Promise<void> {
  const [order, other] = [await seeded(), await seeded()];
  const crowd = await Promise.all(Array.from({ length: 10 }, () => liveOf(order.linkCode)));
  await until(() => crowd.every((connection) => count(connection, 'ready') === 1));

  const eleventh = await liveOf(order.linkCode);
  await eleventh.ended;
  await prepare(order.id);

  expect(eleventh.status).toBe(503);
  expect(eleventh.headers['content-type']).toContain('application/json');
  expect(JSON.parse(eleventh.text())).toMatchObject({ error: 'LIVE_LIMIT_REACHED' });
  await until(() => crowd.every((connection) => count(connection, 'changed') === 1), 2000);
  expect((await liveOf(other.linkCode)).status).toBe(200);
}

async function tooManyOfOneNetwork(): Promise<void> {
  const orders = [await seeded(), await seeded(), await seeded()];
  const ip = { 'X-Forwarded-For': '203.0.113.5' };
  for (const order of orders.slice(0, 2)) {
    for (let seat = 1; seat <= 10; seat++) await liveOf(order.linkCode, ip);
  }

  const next = await liveOf((orders[2] as { linkCode: string }).linkCode, ip);
  await next.ended;

  expect(next.status).toBe(503);
  const elsewhere = { 'X-Forwarded-For': '203.0.113.6' };
  expect((await liveOf((orders[2] as { linkCode: string }).linkCode, elsewhere)).status).toBe(200);
}

// Abre hasta que el servidor, que suelta el lugar al notar el corte, deja pasar una nueva.
async function openWhenFree(linkCode: string): Promise<Live> {
  const limit = Date.now() + 3000;
  for (;;) {
    const connection = await liveOf(linkCode);
    if (connection.status === 200 || Date.now() > limit) return connection;
    await connection.ended;
  }
}

async function pageClosed(): Promise<void> {
  const order = await seeded();
  const crowd = await Promise.all(Array.from({ length: 10 }, () => liveOf(order.linkCode)));
  await until(() => crowd.every((connection) => count(connection, 'ready') === 1));

  crowd[0]?.close();

  expect((await openWhenFree(order.linkCode)).status).toBe(200);
}

describe('GET /public/orders/:id/live: topes', () => {
  it('LU «Too many pages of one order»: la 11 recibe 503 JSON y las 10 siguen', tooManyOfOneOrder);
  it('LU «Too many pages from one network»: la 21 recibe 503 y otra IP entra', tooManyOfOneNetwork);
  it('LU «Page closed»: al cerrar una, la nueva se acepta', pageClosed);
});

async function tooManyOpenings(): Promise<void> {
  const order = await seeded();
  const ip = { 'X-Forwarded-For': '203.0.113.9' };
  for (let opening = 1; opening <= 120; opening++) (await liveOf(order.linkCode, ip)).close();

  const last = await liveOf(order.linkCode, ip);
  await last.ended;
  const read = await fetch(`${base}/public/orders/${order.linkCode}`, { headers: ip });

  expect(last.status).toBe(429);
  expect(read.status).toBe(200);
}

describe('GET /public/orders/:id/live: aperturas', () => {
  it(
    'LU «Too many openings from one IP»: la 121 recibe 429 y leer el pedido sigue en 200',
    tooManyOpenings,
    60_000
  );
});

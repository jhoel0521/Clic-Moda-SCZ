import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import {
  at,
  deskOrder,
  type DeskLineSpec,
  type DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { insertReturnCommand } from './dispatch-sql.js';
import { seedDeskOrder } from './orders-sql.js';

// Un reloj fijo, para que el «hace menos de 10 minutos» del reingreso de un par no dependa de la prueba.
const NOW = at(600);

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: new FakeClock(NOW) }] });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

type Method = 'get' | 'post' | 'put';

interface Route {
  method: Method;
  tail: string;
  body?: object;
}

const db = (): DataSource => app.get(DataSource);
const send = (method: Method, id: string, tail: string, token: string, body?: object) =>
  call(app, method, `/orders/${id}${tail}`, token, body);
const run = (id: string, route: Route, token: string) =>
  send(route.method, id, route.tail, token, route.body);
const rowOf = async (id: string) =>
  (await db().query('SELECT * FROM orders WHERE id = $1', [id]))[0];
const fieldsOf = (res: { body: { issues: { field: string }[] } }): string[] =>
  res.body.issues.map((issue) => issue.field);

const pair = (sku: string): DeskLineSpec => ({
  ...{ sku, productName: `Producto ${sku}`, units: 1 },
  ...{ priceCents: 28000, status: 'SOLD' as const },
});

// Un pedido `PAID` de recojo por preparar, salvo lo que diga la prueba; devuelve su id.
async function seed(over: Partial<DeskOrderSpec> = {}): Promise<string> {
  const spec = deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', paidAt: at(0), ...over });
  return (await seedDeskOrder(db(), spec)).id;
}

const shelve = (sku: string, location: string) =>
  db().query(
    `INSERT INTO stock_levels (variant_id, location)
     SELECT id, $2 FROM product_variants WHERE sku = $1`,
    [sku, location]
  );

async function staffReadsTerminal(): Promise<void> {
  const id = await seed({
    ...{ deliveryMode: 'TERMINAL', deliveryCity: 'Cochabamba', recipientName: 'Luis Rojas' },
    ...{ deliveryStatus: 'SENT', sentAt: at(5), lines: [pair('SAN-37'), pair('BOT-38')] },
  });
  await db().query(
    `UPDATE orders SET tracking = 'TB-88123', warehouse_note = 'llamar antes',
       recipient_phone = '+59170000099' WHERE id = $1`,
    [id]
  );
  await shelve('SAN-37', 'B-3');

  const res = await send('get', id, '', tokens.despacho).expect(200);

  expect(res.body).toMatchObject({ status: 'PAID', deliveryStatus: 'SENT', pickupAt: null });
  expect(res.body).toMatchObject({ sentAt: at(5).toISOString(), tracking: 'TB-88123' });
  expect(res.body).toMatchObject({ note: 'llamar antes', problem: null, returnNote: null });
  expect(res.body).toMatchObject({ returnReason: null, returnedLines: [], restock: [] });
  expect(res.body.sentBy).toEqual(expect.any(String));
  expect(res.body).not.toHaveProperty('linkCode');
}

async function staffContactAndShelves(): Promise<void> {
  const lines = [pair('SAN-37'), pair('BOT-38')];
  const id = await seed({ deliveryMode: 'DELIVERY', deliveryAddress: 'Calle Sucre 123', lines });
  await shelve('SAN-37', 'B-3');

  const res = await send('get', id, '', tokens.despacho).expect(200);

  expect(res.body.contact).toEqual({
    ...{ customerPhone: '+59171234567', customerName: 'Ana', recipientName: null },
    ...{ recipientPhone: null, deliveryAddress: 'Calle Sucre 123', city: null },
  });
  expect(res.body.lines.map((line: { location: string | null }) => line.location)).toEqual([
    'B-3',
    null,
  ]);
}

async function staffReadsAppointment(): Promise<void> {
  const id = await seed({ deliveryStatus: 'PREPARED', pickupAt: at(1500) });

  const res = await send('get', id, '', tokens.atencion).expect(200);

  expect(res.body.pickupAt).toBe(at(1500).toISOString());
}

async function restockStates(): Promise<void> {
  const lines = [pair('SAN-37'), pair('BOT-38')];
  const id = await seed({ deliveryStatus: 'PREPARED', lines });
  const body = { reason: 'PAIR_DAMAGED', restockLines: [1, 2] };

  const closed = await send('post', id, '/return', tokens.atencion, body).expect(200);

  expect(closed.body).toMatchObject({ status: 'PAID', deliveryStatus: 'RETURNED' });
  expect(closed.body).toMatchObject({ returnReason: 'PAIR_DAMAGED', returnedLines: [1, 2] });
  expect(closed.body.restock).toEqual([
    { lineNo: 1, state: 'PENDING' },
    { lineNo: 2, state: 'PENDING' },
  ]);
  await insertReturnCommand(db(), { orderId: id, lineNo: 1, status: 'APPLIED' });
  await insertReturnCommand(db(), { orderId: id, lineNo: 2, status: 'REJECTED' });
  const read = await send('get', id, '', tokens.atencion).expect(200);
  expect(read.body.restock).toEqual([
    { lineNo: 1, state: 'APPLIED' },
    { lineNo: 2, state: 'FAILED' },
  ]);
}

function staffResponseCases(): void {
  it(
    'OD «Staff responses carry the delivery»: paso, horas, seguimiento y nota',
    staffReadsTerminal
  );
  it(
    'OD «Staff responses carry the delivery»: contacto y estante por línea',
    staffContactAndShelves
  );
  it('OD «Staff responses carry the delivery»: la cita del recojo', staffReadsAppointment);
  it(
    'OD «Staff see whether each returned pair is back in stock»: PENDING, APPLIED y FAILED',
    restockStates
  );
}

async function mistakeAndCorrection(): Promise<void> {
  const id = await seed();
  const first = await send('post', id, '/prepared', tokens.atencion).expect(200);
  const back = { from: 'PREPARED', at: first.body.preparedAt };
  await send('post', id, '/step-back', tokens.despacho, back).expect(200);
  await send('post', id, '/prepared', tokens.atencion).expect(200);

  const res = await send('get', id, '/history', tokens.despacho).expect(200);

  const items: { kind: string; detail: string | null; at: string; by: string }[] = res.body.items;
  expect(items.map((item) => item.kind)).toEqual(['PREPARED', 'STEP_BACK', 'PREPARED', 'PAID']);
  expect(items[1]).toMatchObject({ detail: 'PREPARED' });
  for (const item of items) expect([typeof item.at, typeof item.by]).toEqual(['string', 'string']);
}

async function onlyTheCityChanges(): Promise<void> {
  const id = await seed({
    ...{ deliveryMode: 'TERMINAL', deliveryCity: 'Cochabamba', recipientName: 'Luis Rojas' },
  });
  const body = { deliveryMode: 'TERMINAL', city: 'Tarija' };
  await send('put', id, '/delivery', tokens.atencion, body).expect(200);

  const res = await send('get', id, '/history', tokens.atencion).expect(200);

  expect(res.body.items[0]).toMatchObject({ kind: 'DELIVERY_CHANGED', detail: 'city' });
  expect(JSON.stringify(res.body)).not.toMatch(/Cochabamba|Tarija/);
}

function historyCases(): void {
  it(
    'OD «Mistake and correction»: tres entradas con su hora y nombre, y el pago',
    mistakeAndCorrection
  );
  it(
    'OD «Only the city changes»: nombra city, sin ninguna de las dos ciudades',
    onlyTheCityChanges
  );
}

// Las rutas de la entrega con cuerpos que darían 422 o 400 si el pedido fuera visible para Despacho.
const BAD_BODY_ROUTES: Route[] = [
  { method: 'get', tail: '/history' },
  { method: 'post', tail: '/step-back', body: {} },
  { method: 'post', tail: '/problem', body: {} },
  { method: 'put', tail: '/note', body: { note: 'x'.repeat(301) } },
  { method: 'put', tail: '/tracking', body: { tracking: 'x'.repeat(201) } },
  { method: 'put', tail: '/delivery', body: { deliveryMode: 'DELIVERY' } },
];

async function notFoundBeforeInvalid(): Promise<void> {
  const { id } = await seedDeskOrder(db(), deskOrder({ status: 'RESERVED' }));
  const before = await rowOf(id);

  for (const route of BAD_BODY_ROUTES) {
    const res = await run(id, route, tokens.despacho);
    expect([route.tail, res.status, res.body.error]).toEqual([route.tail, 404, 'ORDER_NOT_FOUND']);
  }
  expect(await rowOf(id)).toEqual(before);
}

async function emptyBodiesAre422(): Promise<void> {
  const id = await seed({ deliveryStatus: 'PREPARED' });
  const before = await rowOf(id);
  const post = (tail: string, token: string) => send('post', id, tail, token, {}).expect(422);

  expect(fieldsOf(await post('/step-back', tokens.despacho))).toEqual(['from', 'at']);
  expect(fieldsOf(await post('/problem', tokens.despacho))).toEqual(['kind']);
  expect(fieldsOf(await post('/return', tokens.atencion))).toEqual(['reason', 'restockLines']);
  expect(await rowOf(id)).toEqual(before);
}

async function emptyTextBodiesAre400(): Promise<void> {
  const id = await seed({ deliveryMode: 'TERMINAL', deliveryStatus: 'SENT' });
  await send('put', id, '/note', tokens.atencion, { note: 'llamar antes' }).expect(200);
  await send('put', id, '/tracking', tokens.atencion, { tracking: 'TB-88123' }).expect(200);
  const before = await rowOf(id);

  for (const tail of ['/note', '/tracking']) {
    await send('put', id, tail, tokens.atencion, {}).expect(400);
  }

  expect(await rowOf(id)).toEqual(before);
  expect(before).toMatchObject({ warehouse_note: 'llamar antes', tracking: 'TB-88123' });
}

async function nullClearsTheText(): Promise<void> {
  const id = await seed({ deliveryMode: 'TERMINAL', deliveryStatus: 'SENT' });
  await send('put', id, '/note', tokens.atencion, { note: 'llamar antes' }).expect(200);

  const res = await send('put', id, '/note', tokens.atencion, { note: null }).expect(200);

  expect(res.body.note).toBeNull();
  expect((await rowOf(id)).warehouse_note).toBeNull();
}

// Las cuatro rutas de una devolución con un cuerpo vacío, que daría 422 si el pedido existiera.
const REFUND_TAILS = ['/refunds', '/refunds/1/done', '/refunds/1/reopen', '/refunds/1/void'];

// Despacho recibe 403 antes de buscar el pedido; un id inexistente o sin forma de uuid, 404 antes que
// el 422 del cuerpo (order-refunds D4).
async function refundRoutesTable(): Promise<void> {
  const id = await seed({ refunds: [{ status: 'DUE', amountCents: 10000, openedAt: at(1) }] });
  const before = await rowOf(id);

  for (const tail of REFUND_TAILS) {
    const dispatch = await send('post', id, tail, tokens.despacho, {});
    const unknown = await send('post', randomUUID(), tail, tokens.atencion, {});
    const notUuid = await send('post', 'abc', tail, tokens.atencion, {});
    expect([tail, dispatch.status, unknown.status, notUuid.status]).toEqual([tail, 403, 404, 404]);
    expect([unknown.body.error, notUuid.body.error]).toEqual([
      'ORDER_NOT_FOUND',
      'ORDER_NOT_FOUND',
    ]);
  }
  expect(await rowOf(id)).toEqual(before);
}

function bodyCases(): void {
  it(
    'OL «Roles per route»: Despacho sobre un RESERVED recibe 404 antes que el 422',
    notFoundBeforeInvalid
  );
  it(
    'OL «Roles per route» y «Unknown order id»: las cuatro rutas de devolución',
    refundRoutesTable
  );
  it(
    'OD «Staff leave a tracking and a warehouse note»: {} en step-back, problem y return da 422',
    emptyBodiesAre422
  );
  it(
    'OD «Staff leave a tracking and a warehouse note»: {} en note y tracking da 400 sin borrar',
    emptyTextBodiesAre400
  );
  it('OD «Staff leave a tracking and a warehouse note»: null borra la nota', nullClearsTheText);
}

describe('rutas de despacho del personal', () => {
  describe('respuestas del personal', staffResponseCases);
  describe('historial', historyCases);
  describe('cuerpos y orden de los errores', bodyCases);
});

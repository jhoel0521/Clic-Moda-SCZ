import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';
import { ORDER_RESERVATIONS } from '../../src/orders/application/ports/order-reservations.port.js';
import { insertDescribedVariant, insertRefund } from './orders-sql.js';

let app: INestApplication<App>;
let tokens: StaffTokens;
let phoneSequence = 0;

beforeAll(async () => {
  app = await startApp({ env: { WEB_ORDER_LIMIT: '1000', TRUST_PROXY: 'loopback' } });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;

// Una variante con SKU conocido y stock; devuelve su SKU.
async function skuWithStock(onHand = 5): Promise<string> {
  const sku = `WEB-${randomUUID().slice(0, 8).toUpperCase()}`;
  const variantId = await insertVariant(db(), { sku, productName: `Producto ${sku}` });
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)', [
    variantId.value,
    onHand,
  ]);
  return sku;
}

// El cuerpo de un pedido web válido; cada caso reemplaza campos con `extra`.
const webBody = (sku: string, extra: object = {}): Record<string, unknown> => ({
  ...{ customer: { phone: newPhone(), name: 'Ana' }, deliveryMode: 'PICKUP' },
  lines: [{ sku, units: 1 }],
  ...extra,
});

const postWeb = (body: object, key: string | null = newKey()) => {
  const req = request(app.getHttpServer()).post('/public/orders');
  if (key !== null) req.set('Idempotency-Key', key);
  return req.send(body);
};

const issuesOf = (res: request.Response): string[] =>
  res.body.issues.map((entry: { field: string }) => entry.field);

async function nothingCreated(): Promise<void> {
  expect(await db().query('SELECT 1 FROM orders')).toHaveLength(0);
  expect(await db().query('SELECT 1 FROM customers')).toHaveLength(0);
}

async function inTransit(): Promise<void> {
  const created = await postWeb(webBody(await skuWithStock())).expect(202);

  expect(created.body).toMatchObject({ status: 'RESERVING', code: expect.any(String) });
}

async function missingKey(): Promise<void> {
  const res = await postWeb(webBody(await skuWithStock()), null).expect(422);

  expect(issuesOf(res)).toEqual(['idempotencyKey']);
  await nothingCreated();
}

async function wrongShape(): Promise<void> {
  await postWeb(webBody('X', { lines: 'texto' })).expect(400);

  await nothingCreated();
}

async function terminalAtCreation(): Promise<void> {
  const res = await postWeb(webBody(await skuWithStock(), { deliveryMode: 'TERMINAL' })).expect(
    422
  );

  expect(issuesOf(res)).toEqual(['deliveryMode']);
  await nothingCreated();
}

function shapeCases(): void {
  it(
    'OD «Terminal at creation»: POST /public/orders con TERMINAL da 422 en deliveryMode',
    terminalAtCreation
  );
  it('WC «Web order still in transit»: 202 RESERVING con su código', inTransit);
  it('WC «Missing idempotency key»: 422 en idempotencyKey', missingKey);
  it('WC «Body with the wrong shape»: 400 y nada creado', wrongShape);
}

async function missingName(): Promise<void> {
  const sku = await skuWithStock();
  for (const customer of [{ phone: newPhone() }, { phone: newPhone(), name: '   ' }]) {
    const res = await postWeb(webBody(sku, { customer })).expect(422);
    expect(issuesOf(res)).toEqual(['customer.name']);
  }

  await nothingCreated();
}

async function badPhone(): Promise<void> {
  const customer = { phone: '71234567', name: 'Ana' };

  const res = await postWeb(webBody(await skuWithStock(), { customer })).expect(422);

  expect(issuesOf(res)).toEqual(['customer.phone']);
  await nothingCreated();
}

function customerCases(): void {
  it('WC «Missing name»: 422 en customer.name y nada creado', missingName);
  it('WC «Phone not in E.164»: 422 en customer.phone', badPhone);
}

async function unknownSku(): Promise<void> {
  const lines = [
    { sku: await skuWithStock(), units: 1 },
    { sku: 'NO-EXISTE', units: 1 },
  ];

  const res = await postWeb(webBody('X', { lines })).expect(422);

  expect(issuesOf(res)).toEqual(['lines[1].sku']);
  await nothingCreated();
}

async function sameSkuTwice(): Promise<void> {
  const sku = await skuWithStock();
  const lines = [
    { sku: sku.toUpperCase(), units: 1 },
    { sku: sku.toLowerCase(), units: 1 },
  ];

  const res = await postWeb(webBody('X', { lines })).expect(422);

  expect(res.body.issues).toEqual([
    { field: 'lines[1].sku', message: 'Ese producto está repetido' },
  ]);
  await nothingCreated();
}

function skuCases(): void {
  it('WC «Unknown SKU»: 422 en lines[1].sku y la clienta no queda registrada', unknownSku);
  it('WC «Same SKU twice in different case»: 422 en lines[1].sku', sameSkuTwice);
}

async function doubleSubmit(): Promise<void> {
  const [body, key] = [webBody(await skuWithStock()), newKey()];
  const first = await postWeb(body, key).expect(202);
  await drainAll(app);

  const second = await postWeb(body, key).expect(200);

  expect(second.body).toMatchObject({ id: first.body.id, code: first.body.code });
  expect(await db().query('SELECT 1 FROM orders')).toHaveLength(1);
}

async function retryUnpublished(): Promise<void> {
  const [sku, key] = [await skuWithStock(), newKey()];
  const body = webBody(sku);
  const first = await postWeb(body, key).expect(202);
  await drainAll(app);
  await db().query(
    'UPDATE products SET active = false WHERE id = (SELECT product_id FROM product_variants WHERE sku = $1)',
    [sku]
  );

  const retry = await postWeb(body, key).expect(200);

  expect(retry.body.id).toBe(first.body.id);
}

async function otherContent(): Promise<void> {
  const [sku, key] = [await skuWithStock(), newKey()];
  const customer = { phone: newPhone(), name: 'Ana' };
  await postWeb(webBody(sku, { customer }), key).expect(202);
  await drainAll(app);

  const lines = [{ sku, units: 2 }];
  const res = await postWeb(webBody(sku, { customer, lines }), key).expect(409);

  expect(res.body.error).toBe('ORDER_IDEMPOTENCY_CONFLICT');
  expect(await db().query('SELECT 1 FROM orders')).toHaveLength(1);
}

// El formato del código de enlace: 10 caracteres de 0-9 y A-Z sin I, L, O ni U.
const LINK_CODE = /^[0-9A-HJKMNP-TV-Z]{10}$/;

async function sameOrderRepeated(): Promise<void> {
  const [body, key] = [webBody(await skuWithStock()), newKey()];
  const first = await postWeb(body, key).expect(202);
  await drainAll(app);

  const second = await postWeb(body, key).expect(200);

  expect(first.body.linkCode).toMatch(LINK_CODE);
  expect(second.body.linkCode).toBe(first.body.linkCode);
}

function replayCases(): void {
  it('WC «Double submit»: la segunda da 200 con el mismo id y código', doubleSubmit);
  it(
    'LK «Same order repeated»: la misma Idempotency-Key devuelve el mismo código de enlace',
    sameOrderRepeated
  );
  it('WC «Retry after the product was unpublished»: 200 y no 422', retryUnpublished);
  it('WC «Same key, other content»: 409 ORDER_IDEMPOTENCY_CONFLICT', otherContent);
}

describe('POST /public/orders', () => {
  describe('forma y clave', shapeCases);
  describe('clienta', customerCases);
  describe('SKU', skuCases);
  describe('repetir la clave', replayCases);
});

const SANDALIA = {
  ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
  photos: [
    { position: 0, alt: 'Sandalia Mia negra', revision: 2, published: true, color: 'Negro' },
    { position: 1, alt: 'Sandalia Mia beige', revision: 3, published: true, color: 'Beige' },
  ],
};

// El SKU de una variante descrita con foto y con stock.
async function describedSku(): Promise<string> {
  const variantId = await insertDescribedVariant(db(), SANDALIA);
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 5)', [variantId]);
  const rows: { sku: string }[] = await db().query(
    'SELECT sku FROM product_variants WHERE id = $1',
    [variantId]
  );
  return rows[0]?.sku ?? '';
}

const ALLOWED = new Set([
  ...['id', 'code', 'linkCode', 'status', 'deliveryMode', 'deliveryStatus', 'totalCents'],
  'expiresAt',
  ...['createdAt', 'lines'],
  ...['lineNo', 'productName', 'slug', 'size', 'color', 'sku', 'units', 'priceCents', 'photo'],
  ...['alt', 'thumb', 'card'],
  // Las devoluciones, solo con su estado, lo devuelto y la hora (order-refunds D4).
  ...['refunds', 'cents', 'at'],
]);

// Todas las claves de un valor JSON, también las de objetos y listas anidados.
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
}

const getPublic = (id: string, ip?: string) => {
  const req = request(app.getHttpServer()).get(`/public/orders/${id}`);
  return ip ? req.set('X-Forwarded-For', ip) : req;
};

// Claves que la vista pública nunca lleva, aunque el pedido las tenga.
const PRIVATE_KEYS = [
  ...['deliveryAddress', 'preparedAt', 'preparedBy', 'deliveredAt', 'deliveredBy'],
  ...['sentAt', 'sentBy', 'returnedAt', 'returnedBy', 'returnReason', 'returnedLines'],
  ...['pickupAt', 'city', 'recipientName', 'recipientPhone', 'tracking', 'note', 'problem'],
  ...['returnNote', 'location', 'restock', 'contact'],
];
const ADDRESS = 'Calle Sucre 123, Equipetrol';

const putDelivery = (id: string, body: object) =>
  call(app, 'put', `/orders/${id}/delivery`, tokens.atencion, body);

async function allowedKeysOnly(): Promise<void> {
  const body = webBody(await describedSku(), { deliveryMode: 'DELIVERY' });
  const created = await postWeb(body).expect(202);
  await drainAll(app);
  await putDelivery(created.body.id, { deliveryMode: 'DELIVERY', address: ADDRESS }).expect(200);

  const read = await getPublic(created.body.id).expect(200);

  for (const answer of [created.body, read.body]) {
    expect(keysOf(answer).filter((key) => !ALLOWED.has(key))).toEqual([]);
    expect(keysOf(answer).filter((key) => PRIVATE_KEYS.includes(key))).toEqual([]);
    expect(JSON.stringify(answer)).not.toContain(ADDRESS);
    expect(answer.lines[0].photo).toMatchObject({ alt: 'Sandalia Mia beige' });
  }
}

async function linePhoto(): Promise<void> {
  const created = await postWeb(webBody(await describedSku())).expect(202);
  await drainAll(app);

  const read = await getPublic(created.body.id).expect(200);

  expect(read.body.lines[0].photo.alt).toBe('Sandalia Mia beige');
  expect(created.body.lines[0].photo.alt).toBe('Sandalia Mia beige');
}

async function linkCodeInPublicView(): Promise<void> {
  const created = await postWeb(webBody(await skuWithStock())).expect(202);
  await drainAll(app);
  const stored = await db().query('SELECT link_code FROM orders WHERE id = $1', [created.body.id]);

  const read = await getPublic(created.body.id).expect(200);

  expect(created.body.linkCode).toMatch(LINK_CODE);
  expect([read.body.linkCode, created.body.linkCode]).toEqual([
    stored[0].link_code,
    stored[0].link_code,
  ]);
}

// Un pedido web pagado: confirma Atención y corre la cola.
async function paidWebOrder(deliveryMode: 'PICKUP' | 'DELIVERY'): Promise<string> {
  const created = await postWeb(webBody(await skuWithStock(), { deliveryMode })).expect(202);
  await drainAll(app);
  await call(app, 'post', `/orders/${created.body.id}/confirm-payment`, tokens.atencion);
  await drainAll(app);
  return created.body.id;
}

async function deliveryStepInPublicView(): Promise<void> {
  const id = await paidWebOrder('DELIVERY');
  const step = async (): Promise<string> => (await getPublic(id).expect(200)).body.deliveryStatus;
  const advance = (path: string) => call(app, 'post', `/orders/${id}/${path}`, tokens.despacho);
  await putDelivery(id, { deliveryMode: 'DELIVERY', address: ADDRESS }).expect(200);

  const steps = [await step()];
  for (const path of ['prepared', 'sent', 'delivered']) {
    await advance(path).expect(200);
    steps.push(await step());
  }

  expect(steps).toEqual(['PENDING', 'PREPARED', 'SENT', 'DELIVERED']);
  const events = await db().query(
    'SELECT payload::text AS text FROM domain_events WHERE aggregate_id = $1',
    [id]
  );
  expect(events.length).toBeGreaterThan(0);
  expect(JSON.stringify(events)).not.toContain(ADDRESS);
}

// Mañana a las 15:00 de La Paz (19:00 UTC): dentro del horario y de los 14 días de una cita.
function tomorrowAtThree(): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 19)
  ).toISOString();
}

const NEW_PRIVATE_TEXT = ['Cochabamba', 'Luis Rojas', '+59170000099', 'TB-88123', 'llamar antes'];

// Un pedido web de terminal con ciudad, quien recibe, teléfono, guía, nota y problema abierto.
async function terminalWithEverything(): Promise<string> {
  const id = await paidWebOrder('DELIVERY');
  const terminal = {
    ...{ deliveryMode: 'TERMINAL', city: 'Cochabamba', recipientName: 'Luis Rojas' },
    recipientPhone: '+59170000099',
  };
  await putDelivery(id, terminal).expect(200);
  for (const path of ['prepared', 'sent']) {
    await call(app, 'post', `/orders/${id}/${path}`, tokens.despacho).expect(200);
  }
  await call(app, 'put', `/orders/${id}/tracking`, tokens.despacho, {
    tracking: 'TB-88123',
  }).expect(200);
  await call(app, 'put', `/orders/${id}/note`, tokens.despacho, { note: 'llamar antes' }).expect(
    200
  );
  const problem = { kind: 'NOT_RECEIVED', note: 'no contesta' };
  await call(app, 'post', `/orders/${id}/problem`, tokens.despacho, problem).expect(200);
  return id;
}

async function expectNoNewData(id: string): Promise<void> {
  const read = await getPublic(id).expect(200);
  const events = await db().query('SELECT payload::text AS text FROM domain_events');

  expect(read.body.deliveryStatus).toBe('SENT');
  expect(keysOf(read.body).filter((key) => !ALLOWED.has(key))).toEqual([]);
  expect(keysOf(read.body).filter((key) => PRIVATE_KEYS.includes(key))).toEqual([]);
  for (const text of [...NEW_PRIVATE_TEXT, 'no contesta']) {
    expect(JSON.stringify(read.body)).not.toContain(text);
    expect(JSON.stringify(events)).not.toContain(text);
  }
}

async function newDataNeverLeaves(): Promise<void> {
  const terminalId = await terminalWithEverything();
  await expectNoNewData(terminalId);

  const pickupId = await paidWebOrder('PICKUP');
  const cita = { deliveryMode: 'PICKUP', pickupAt: tomorrowAtThree() };
  await putDelivery(pickupId, cita).expect(200);
  const read = await getPublic(pickupId).expect(200);

  expect(keysOf(read.body)).not.toContain('pickupAt');
  expect(JSON.stringify(read.body)).not.toContain(cita.pickupAt);
}

async function followOrder(): Promise<void> {
  const created = await postWeb(webBody(await skuWithStock())).expect(202);
  const inTransit = await getPublic(created.body.id).expect(200);
  await drainAll(app);

  const res = await getPublic(created.body.id).expect(200);

  expect(inTransit.body.status).toBe('RESERVING');
  expect(res.body).toMatchObject({
    id: created.body.id,
    status: 'RESERVED',
    code: created.body.code,
  });
  expect(res.body.lines).toHaveLength(1);
  expect(res.headers['cache-control']).toBe('no-store');
}

async function staffNotPublic(): Promise<void> {
  const variantId = await stockedVariant(app, 5);
  const staff = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, staff, 'RESERVED');
  const spy = vi.spyOn(app.get(ORDER_RESERVATIONS), 'listByHolder');

  const bodies = [];
  for (const id of [staff, randomUUID(), 'abc']) {
    bodies.push((await getPublic(id).expect(404)).body);
  }

  expect(bodies[0]).toMatchObject({ statusCode: 404, error: 'ORDER_NOT_FOUND' });
  expect(bodies[1]).toEqual(bodies[0]);
  expect(bodies[2]).toEqual(bodies[0]);
  expect(spy).not.toHaveBeenCalled();
  spy.mockRestore();
}

async function tooManyReads(): Promise<void> {
  const created = await postWeb(webBody(await skuWithStock())).expect(202);
  const ip = '203.0.113.9';
  for (let read = 1; read <= 120; read++) await getPublic(created.body.id, ip).expect(200);

  await getPublic(created.body.id, ip).expect(429);

  await getPublic(created.body.id).expect(200);
}

// Un pedido web pagado con tres devoluciones: una por devolver, una devuelta por efectivo con su nota y
// una quitada. La clienta ve las dos primeras, sin motivo, medio, notas ni personas.
async function refundsInPublicView(): Promise<void> {
  const id = await paidWebOrder('PICKUP');
  const doneAt = new Date('2026-12-02T11:00:00.000Z');
  await insertRefund(db(), { orderId: id, no: 1, amountCents: 5000, note: 'Pagó dos veces' });
  await insertRefund(db(), {
    ...{ orderId: id, no: 2, status: 'DONE', amountCents: 8000, returnedCents: 7000 },
    ...{ method: 'CASH', doneNote: 'Le faltaba el cambio', at: doneAt },
    openedAt: new Date('2026-12-02T10:00:00.000Z'),
  });
  await insertRefund(db(), { orderId: id, no: 3, status: 'VOID', voidNote: 'Era otro pedido' });

  const read = await getPublic(id).expect(200);

  expect(read.body.refunds).toEqual([
    { status: 'DUE', cents: null, at: null },
    { status: 'DONE', cents: 7000, at: doneAt.toISOString() },
  ]);
  const text = JSON.stringify(read.body);
  for (const secret of ['Pagó dos veces', 'Le faltaba', 'Era otro', 'CASH', 'EXTRA', 'VOID']) {
    expect(text).not.toContain(secret);
  }
}

async function newWebOrderHasNoRefunds(): Promise<void> {
  const created = await postWeb(webBody(await skuWithStock())).expect(202);

  expect(created.body.refunds).toEqual([]);
}

describe('GET /public/orders/:id: devoluciones', () => {
  it('WC «Refund in the public view»: DUE y DONE, sin las VOID ni sus datos', refundsInPublicView);
  it('WC «New order»: el POST trae refunds vacío', newWebOrderHasNoRefunds);
});

describe('GET /public/orders/:id', () => {
  it('WC «Allowed keys only»: solo claves permitidas en el POST y en el GET', allowedKeysOnly);
  it(
    'WC «Delivery step in the public view»: el paso sin horas, personas ni dirección',
    deliveryStepInPublicView
  );
  it(
    'WC «Link code in the public view»: el POST y el GET traen el código guardado',
    linkCodeInPublicView
  );
  it('WC «Line photo»: la línea «Beige» muestra la foto «Beige» que no es la principal', linePhoto);
  it('WC «Follow a web order»: 200 con no-store, también en tránsito', followOrder);
  it(
    'OD «The new data never leaves staff routes»: ciudad, teléfono, guía, nota, problema y cita',
    newDataNeverLeaves,
    60_000
  );
  it('WC «Staff order is not public»: 404 igual que un id ajeno y abc', staffNotPublic);
  it('WC «Too many reads from one IP»: la lectura 121 recibe 429', tooManyReads, 60_000);
});

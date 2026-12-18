import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { stockedVariant } from '../support/work.js';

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
const newKey = (): string => `clave-${randomUUID()}`;

// POST /orders con la sesión de Atención; `key` null omite la cabecera.
function postOrder(body: object, key: string | null = newKey()) {
  const req = request(app.getHttpServer()).post('/orders');
  req.set('Authorization', `Bearer ${tokens.atencion}`);
  if (key !== null) req.set('Idempotency-Key', key);
  return req.send(body);
}

const count = async (table: string): Promise<number> =>
  (await db().query(`SELECT count(*)::int AS n FROM ${table}`))[0].n;
const nothingCreated = async (): Promise<void> => {
  expect(await count('orders')).toBe(0);
  expect(await count('customers')).toBe(0);
};

// El cuerpo de un pedido válido de Atención, con campos que cada caso reemplaza.
const body = (variantId: string, extra: object = {}): object => ({
  ...{ customer: { phone: '+59170000010' }, deliveryMode: 'PICKUP' },
  lines: [{ variantId, units: 1 }],
  ...extra,
});

const issuesOf = (res: request.Response): string[] =>
  res.body.issues.map((entry: { field: string }) => entry.field);
const unit = (variantId: string, units = 1) => ({ variantId, units });
const randomLines = (size: number) => Array.from({ length: size }, () => unit(randomUUID()));
const customer = (name: string) => ({ customer: { phone: '+59170000010', name } });

type FieldCase = [string, (variantId: string) => object, string[]];
const FIELD_CASES: FieldCase[] = [
  ['teléfono sin E.164', (v) => body(v, { customer: { phone: '70000001' } }), ['customer.phone']],
  ['nombre de 81 caracteres', (v) => body(v, customer('a'.repeat(81))), ['customer.name']],
  ['nombre de solo espacios', (v) => body(v, customer('   ')), ['customer.name']],
  ['código y líneas a la vez', (v) => body(v, { cartCode: '0A1B2C3D' }), ['cartCode']],
  ['ni código ni líneas', (v) => body(v, { lines: undefined }), ['cartCode']],
  ['líneas vacías', (v) => body(v, { lines: [] }), ['lines']],
  ['11 líneas', (v) => body(v, { lines: randomLines(11) }), ['lines']],
  [
    '11 unidades en total',
    (v) => body(v, { lines: [unit(randomUUID(), 6), unit(randomUUID(), 5)] }),
    ['lines'],
  ],
  ['una línea de 0 unidades', (v) => body(v, { lines: [unit(v, 0)] }), ['lines[0].units']],
  ['modalidad MOTO', (v) => body(v, { deliveryMode: 'MOTO' }), ['deliveryMode']],
  ['modalidad TERMINAL', (v) => body(v, { deliveryMode: 'TERMINAL' }), ['deliveryMode']],
];

async function fieldError(_name: string, build: FieldCase[1], fields: string[]): Promise<void> {
  const res = await postOrder(build(await stockedVariant(app, 3))).expect(422);

  expect(res.body.error).toBe('FIELD_VALIDATION');
  expect(issuesOf(res)).toEqual(fields);
  await nothingCreated();
}

async function wrongShape(): Promise<void> {
  await postOrder(body('x', { lines: 'texto' })).expect(400);

  await nothingCreated();
}

async function missingKey(): Promise<void> {
  const variantId = await stockedVariant(app, 2);

  const res = await postOrder(body(variantId), null).expect(422);

  expect(issuesOf(res)).toEqual(['idempotencyKey']);
  await nothingCreated();
}

async function invalidKey(): Promise<void> {
  const variantId = await stockedVariant(app, 2);

  const res = await postOrder(body(variantId), 'corta').expect(422);

  expect(issuesOf(res)).toEqual(['idempotencyKey']);
  await nothingCreated();
}

async function repeatedVariant(): Promise<void> {
  const variantId = await stockedVariant(app, 3);

  const res = await postOrder(body(variantId, { lines: [unit(variantId), unit(variantId)] }));

  expect(res.status).toBe(422);
  expect(issuesOf(res)).toEqual(['lines[1].variantId']);
  await nothingCreated();
}

describe('POST /orders: forma y errores por campo', () => {
  it.each(FIELD_CASES)(
    'OL «Field errors» y OD «New orders ask only for home delivery or pickup»: %s',
    fieldError
  );
  it('OL «Body with the wrong shape»: 400 y nada creado', wrongShape);
  it('OL «Missing key»: 422 en idempotencyKey', missingKey);
  it('OL «Invalid key format»: 422 en idempotencyKey', invalidKey);
  it('OL «Repeated variant in the lines»: 422 en lines[1].variantId', repeatedVariant);
});

async function unavailableVariant(): Promise<void> {
  const [good, bad] = [await stockedVariant(app, 2), await stockedVariant(app, 2)];
  await db().query('UPDATE product_variants SET active = false WHERE id = $1', [bad]);

  const res = await postOrder(body(good, { lines: [unit(good), unit(bad)] })).expect(422);

  expect(issuesOf(res)).toEqual(['lines[1].variantId']);
  expect(await count('orders')).toBe(0);
}

async function unknownVariant(): Promise<void> {
  const res = await postOrder(body('x', { lines: [unit(randomUUID())] })).expect(422);

  expect(issuesOf(res)).toEqual(['lines[0].variantId']);
  expect(await count('orders')).toBe(0);
}

async function invalidRef(): Promise<void> {
  const variantId = await stockedVariant(app, 2);

  const res = await postOrder(body(variantId, { ref: 'Live Dic!' })).expect(422);

  expect(issuesOf(res)).toEqual(['ref']);
  expect(await count('orders')).toBe(0);
}

async function directRef(): Promise<void> {
  const variantId = await stockedVariant(app, 2);

  const res = await postOrder(body(variantId, { ref: 'live-dic' }));

  expect([201, 202]).toContain(res.status);
  expect(res.body.ref).toBe('live-dic');
  const [row] = await db().query('SELECT ref, cart_code FROM orders WHERE id = $1', [res.body.id]);
  expect(row).toEqual({ ref: 'live-dic', cart_code: null });
}

async function errorBodyOnCreate(): Promise<void> {
  const variantId = await stockedVariant(app, 2);

  const res = await postOrder(body(variantId, { lines: [unit(variantId, 0)] })).expect(422);

  expect(res.body).toMatchObject({ statusCode: 422, error: 'FIELD_VALIDATION' });
  expect(res.body.issues).toHaveLength(1);
  expect(res.body.issues[0].field).toBe('lines[0].units');
}

describe('POST /orders: variantes, ref y formato del error', () => {
  it('OL «Unavailable variant in the lines»: 422 en lines[1].variantId', unavailableVariant);
  it('OL «Unknown variant in the lines»: 422 en lines[0].variantId', unknownVariant);
  it('OL «Invalid ref on create»: 422 en ref', invalidRef);
  it('OL «Direct ref without a cart»: el pedido guarda el ref', directRef);
  it('OL «Error bodies» al crear: 422 FIELD_VALIDATION con issues', errorBodyOnCreate);
});

async function meId(): Promise<string> {
  const me = await request(app.getHttpServer())
    .get('/auth/me')
    .set('Authorization', `Bearer ${tokens.atencion}`);
  return me.body.id;
}

async function orderFromLines(): Promise<void> {
  const variantId = await stockedVariant(app, 5);
  await db().query('UPDATE product_variants SET price_cents = 35000 WHERE id = $1', [variantId]);
  const first = await postOrder(body(variantId)).expect(202);
  const payload = body(variantId, { lines: [unit(variantId, 2)], ...customerNamed('Ana') });

  const res = await postOrder(payload);

  expect(res.status).toBe(202);
  expect(res.body).toMatchObject({ status: 'RESERVING', source: 'STAFF', attempt: 1 });
  expect(res.body).toMatchObject({ createdBy: await meId(), deliveryMode: 'PICKUP' });
  expect(res.body.number).toBeGreaterThan(first.body.number);
  expect(res.body.totalCents).toBe(70000);
  expect(res.body.lines[0]).toMatchObject({ units: 2, priceCents: 35000, status: 'REQUESTED' });
  expect(res.body.contact).toEqual({
    ...{ customerPhone: '+59170000011', customerName: 'Ana', recipientName: null },
    ...{ recipientPhone: null, deliveryAddress: null, city: null },
  });
  const rows = await db().query('SELECT id FROM customers WHERE phone = $1', ['+59170000011']);
  expect(rows.map((row: { id: string }) => row.id)).toEqual([res.body.customerId]);
}

const customerNamed = (name: string) => ({ customer: { phone: '+59170000011', name } });

describe('POST /orders: crear desde líneas', () => {
  it('OL «Order from lines»: 202 con la cola apagada y el pedido RESERVING', orderFromLines);
});

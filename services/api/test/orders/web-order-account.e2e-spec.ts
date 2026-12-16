import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { signUpCustomer } from '../support/accounts.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';

const BASE_ENV = { TRUST_PROXY: 'loopback', CUSTOMER_AUTH_LIMIT: '1000' };

let app: INestApplication<App>;
let tokens: StaffTokens;
let sku: string;
let phoneSequence = 0;

const db = (): DataSource => app.get(DataSource);
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;

// Una app por bloque con el entorno dado; cada caso vacía el catálogo y siembra una variante.
function useApp(env: Record<string, string>): void {
  beforeAll(async () => {
    app = await startApp({ env: { ...BASE_ENV, ...env } });
    tokens = await seedTokens(app);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetCatalog(app);
    sku = `ACC-${randomUUID().slice(0, 8).toUpperCase()}`;
    const variant = await insertVariant(db(), { sku, productName: `P ${sku}` });
    await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 50)', [
      variant.value,
    ]);
  });
}

interface WebOptions {
  cookie?: string;
  bearer?: string;
  ip?: string;
  key?: string;
  phone?: string;
  units?: number;
}

// POST /public/orders; la sesión, el token o la IP van solo si el caso los pide.
function postWeb(options: WebOptions = {}): request.Test {
  const req = request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', options.key ?? newKey());
  if (options.cookie) req.set('Cookie', options.cookie);
  if (options.bearer) req.set('Authorization', `Bearer ${options.bearer}`);
  if (options.ip) req.set('X-Forwarded-For', options.ip);
  return req.send({
    customer: { phone: options.phone ?? newPhone(), name: 'Ana' },
    lines: [{ sku, units: options.units ?? 1 }],
    deliveryMode: 'PICKUP',
  });
}

const accountOf = async (orderId: string): Promise<string | null> =>
  (
    (await db().query('SELECT account_id FROM orders WHERE id = $1', [orderId])) as Record<
      string,
      string | null
    >[]
  )[0]?.account_id ?? null;

const count = async (table: string): Promise<number> =>
  ((await db().query(`SELECT count(*)::int AS n FROM ${table}`)) as { n: number }[])[0]
    ?.n as number;

async function seventhOfOneAccount(): Promise<void> {
  const { cookie } = await signUpCustomer(app);
  for (let sent = 1; sent <= 6; sent++) await postWeb({ cookie, ip: '203.0.113.1' }).expect(202);

  await postWeb({ cookie, ip: '203.0.113.1' }).expect(429);

  expect(await count('orders')).toBe(6);
}

async function anotherAccountSameIp(): Promise<void> {
  const first = await signUpCustomer(app);
  const second = await signUpCustomer(app);
  for (let sent = 1; sent <= 6; sent++) {
    await postWeb({ cookie: first.cookie, ip: '203.0.113.1' }).expect(202);
  }
  await postWeb({ cookie: first.cookie, ip: '203.0.113.1' }).expect(429);

  await postWeb({ cookie: second.cookie, ip: '203.0.113.1' }).expect(202);
}

function limitCases(): void {
  it('WC «Seventh order of one account»: el séptimo da 429 y hay 6 pedidos', seventhOfOneAccount);
  it('WC «Another account on the same IP»: la otra cuenta se procesa', anotherAccountSameIp);
}

describe('POST /public/orders: límite por cuenta', () => {
  useApp({ WEB_ORDER_LIMIT: '6', ORDER_MAX_PAIRS_PER_CUSTOMER: '20' });
  limitCases();
});

async function withSession(): Promise<void> {
  const { account, cookie } = await signUpCustomer(app);

  const created = await postWeb({ cookie }).expect(202);

  expect(await accountOf(created.body.id)).toBe(account.id);
  const listed = await request(app.getHttpServer()).get('/customer/orders').set('Cookie', cookie);
  expect(listed.body.items.map((item: { id: string }) => item.id)).toEqual([created.body.id]);
}

async function withoutSession(): Promise<void> {
  const created = await postWeb().expect(202);

  expect(await accountOf(created.body.id)).toBeNull();
}

async function replayByAnother(): Promise<void> {
  const first = await signUpCustomer(app);
  const other = await signUpCustomer(app);
  const options = { key: newKey(), phone: newPhone() };
  const created = await postWeb({ ...options, cookie: first.cookie }).expect(202);

  const replay = await postWeb({ ...options, cookie: other.cookie });

  expect([200, 202]).toContain(replay.status);
  expect(replay.body.id).toBe(created.body.id);
  expect(await accountOf(created.body.id)).toBe(first.account.id);
  expect(await count('orders')).toBe(1);
}

async function staffToken(): Promise<void> {
  const created = await postWeb({ bearer: tokens.gerente }).expect(202);

  expect(await accountOf(created.body.id)).toBeNull();
}

async function unknownCookie(): Promise<void> {
  const created = await postWeb({ cookie: 'clic_customer_sid=inventada' }).expect(202);

  expect(await accountOf(created.body.id)).toBeNull();
}

async function sameShape(): Promise<void> {
  const { cookie } = await signUpCustomer(app);

  const signed = await postWeb({ cookie }).expect(202);
  const anonymous = await postWeb().expect(202);

  expect(Object.keys(signed.body).sort()).toEqual(Object.keys(anonymous.body).sort());
}

function sessionCases(): void {
  it('WC «Order with a session»: el pedido es de la cuenta y sale en su lista', withSession);
  it('WC «Order without a session»: el pedido queda sin cuenta', withoutSession);
  it('WC «Replay by another account»: devuelve el original y no cambia su cuenta', replayByAnother);
  it('WC «Staff token on a web order»: se crea sin cuenta', staffToken);
  it('WC «Unknown cookie on a web order»: se crea sin cuenta y sin 401', unknownCookie);
  it('WC «Same response shape»: las claves son las mismas con y sin sesión', sameShape);
}

describe('POST /public/orders: sesión opcional', () => {
  useApp({ WEB_ORDER_LIMIT: '1000' });
  sessionCases();
});

async function thirdPair(): Promise<void> {
  const { cookie } = await signUpCustomer(app);
  await postWeb({ cookie, units: 2 }).expect(202);
  const reservations = await count('stock_reservations');

  const res = await postWeb({ cookie, units: 1 }).expect(409);

  expect(res.body.error).toBe('ACCOUNT_PAIR_LIMIT_EXCEEDED');
  expect(await count('orders')).toBe(1);
  expect(await count('stock_reservations')).toBe(reservations);
}

async function retryWhileFull(): Promise<void> {
  const { cookie } = await signUpCustomer(app);
  const options = { cookie, units: 2, key: newKey(), phone: newPhone() };
  const created = await postWeb(options).expect(202);

  const retry = await postWeb(options);

  expect([200, 202]).toContain(retry.status);
  expect(retry.body.id).toBe(created.body.id);
  expect(await count('orders')).toBe(1);
}

describe('POST /public/orders: pares por cuenta', () => {
  useApp({ WEB_ORDER_LIMIT: '1000' });
  it('WC «Third pair of one account»: 409 ACCOUNT_PAIR_LIMIT_EXCEEDED y nada se crea', thirdPair);
  it('WC «Retry while the account is full»: la misma clave devuelve el pedido', retryWhileFull);
});

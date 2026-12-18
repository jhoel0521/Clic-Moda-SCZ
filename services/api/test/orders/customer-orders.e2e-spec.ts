import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { signUpCustomer, type SignedUpCustomer } from '../support/accounts.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey, orderBody, postOrder } from '../support/orders-api.js';
import { seedAccountOrder } from './orders-sql.js';

let app: INestApplication<App>;
let tokens: StaffTokens;
let sku: string;
let variantId: string;
let phoneSequence = 0;

const db = (): DataSource => app.get(DataSource);
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;

beforeAll(async () => {
  const env = { WEB_ORDER_LIMIT: '1000', TRUST_PROXY: 'loopback', CUSTOMER_AUTH_LIMIT: '1000' };
  app = await startApp({ env });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
  sku = `CO-${randomUUID().slice(0, 8).toUpperCase()}`;
  variantId = (await insertVariant(db(), { sku, productName: `P ${sku}` })).value;
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 50)', [variantId]);
});

// Un pedido web de la tienda; con `cookie` es de esa cuenta y sin ella queda sin cuenta.
async function placeWeb(cookie?: string, phone: string = newPhone()): Promise<string> {
  const req = request(app.getHttpServer()).post('/public/orders').set('Idempotency-Key', newKey());
  if (cookie) req.set('Cookie', cookie);
  const body = { customer: { phone, name: 'Ana' }, lines: [{ sku, units: 1 }] };
  const res = await req.send({ ...body, deliveryMode: 'PICKUP' }).expect(202);
  return res.body.id;
}

const claim = (cookie: string, orderId: string): request.Test =>
  request(app.getHttpServer())
    .post('/customer/orders/claim')
    .set('Cookie', cookie)
    .send({ orderId });

const list = (cookie: string, query = ''): request.Test =>
  request(app.getHttpServer()).get(`/customer/orders${query}`).set('Cookie', cookie);

const accountOf = async (orderId: string): Promise<string | null> =>
  (
    (await db().query('SELECT account_id FROM orders WHERE id = $1', [orderId])) as Record<
      string,
      string | null
    >[]
  )[0]?.account_id ?? null;

const idsOf = (res: request.Response): string[] =>
  res.body.items.map((item: { id: string }) => item.id);

async function claimJustPlaced(): Promise<void> {
  const orderId = await placeWeb();
  const { account, cookie } = await signUpCustomer(app);

  const res = await claim(cookie, orderId).expect(200);

  expect(res.body).toEqual({ orderId });
  expect(res.headers['cache-control']).toBe('no-store');
  expect(await accountOf(orderId)).toBe(account.id);
  expect(idsOf(await list(cookie).expect(200))).toEqual([orderId]);
}

async function claimMine(): Promise<void> {
  const { account, cookie } = await signUpCustomer(app);
  const orderId = await placeWeb(cookie);

  const res = await claim(cookie, orderId).expect(200);

  expect(res.body).toEqual({ orderId });
  expect(await accountOf(orderId)).toBe(account.id);
}

async function claimOfAnother(): Promise<void> {
  const owner = await signUpCustomer(app);
  const other = await signUpCustomer(app);
  const orderId = await placeWeb(owner.cookie);

  const res = await claim(other.cookie, orderId).expect(404);

  expect(res.body.error).toBe('ORDER_NOT_FOUND');
  expect(await accountOf(orderId)).toBe(owner.account.id);
}

async function claimStaffOrUnknown(): Promise<void> {
  const { cookie } = await signUpCustomer(app);
  const staff = await postOrder(app, tokens.atencion, orderBody(variantId)).expect(202);

  for (const orderId of [staff.body.id, randomUUID(), 'abc']) {
    const res = await claim(cookie, orderId).expect(404);
    expect(res.body.error).toBe('ORDER_NOT_FOUND');
  }

  expect(await accountOf(staff.body.id)).toBeNull();
}

function claimCases(): void {
  it('OH «Claim the order just placed»: 200 y sale en su historial', claimJustPlaced);
  it('OH «Claim an order already mine»: 200 y nada cambia', claimMine);
  it('OH «Order of another account»: 404 y sigue en la otra cuenta', claimOfAnother);
  it('OH «Claim a staff or unknown order»: tres 404', claimStaffOrUnknown);
}

describe('POST /customer/orders/claim', claimCases);

// Siembra `count` pedidos de la cuenta, del más viejo al más nuevo (un día de diferencia).
async function seedMany(account: SignedUpCustomer, count: number): Promise<void> {
  for (let index = 0; index < count; index++) {
    const createdAt = new Date(Date.now() - (count - index) * 86_400_000);
    await seedAccountOrder(db(), { accountId: account.account.id, status: 'PAID', createdAt });
  }
}

// Datos personales conocidos de la clienta de los pedidos sembrados: ninguno puede salir en la lista.
const ADDRESS = 'Calle Sucre 123, Equipetrol';
const SECRETS = ['+59171230001', '71230001', 'Ana Maria Quispe', 'Rosa Flores Mamani', ADDRESS];
const PERSONAL = {
  ...{ phone: '+59171230001', customerName: 'Ana Maria Quispe' },
  recipientName: 'Rosa Flores Mamani',
};
const DESCRIBED_LINE = {
  ...{ sku: 'SAN-DOR-37', productName: 'Sandalia Dorada', units: 2, priceCents: 15000 },
  status: 'ACTIVE' as const,
};

async function twoOrders(): Promise<void> {
  const mine = await signUpCustomer(app);
  const day = 86_400_000;
  const base = { accountId: mine.account.id, ...PERSONAL };
  const line = { ...DESCRIBED_LINE, status: 'SOLD' as const };
  const createdAt = new Date(Date.now() - day);
  const home = { deliveryMode: 'DELIVERY' as const, deliveryAddress: ADDRESS };
  const delivered = { ...home, deliveryStatus: 'DELIVERED' as const };
  const paidOrder = { ...base, ...delivered, status: 'PAID' as const, createdAt, lines: [line] };
  const paid = await seedAccountOrder(db(), paidOrder);
  const lines = [DESCRIBED_LINE];
  const held = await seedAccountOrder(db(), { ...base, status: 'RESERVED', lines });

  const res = await list(mine.cookie).expect(200);

  expect(idsOf(res)).toEqual([held.id, paid.id]);
  expect(res.body.items.map((item: { deliveryStatus: string }) => item.deliveryStatus)).toEqual([
    ...['PENDING', 'DELIVERED'],
  ]);
  expect(res.body).toMatchObject({ total: 2, page: 1 });
  expect(JSON.stringify(res.body)).not.toContain('deliveryAddress');
  expect(res.headers['cache-control']).toBe('no-store');
  noPersonalData(JSON.stringify(res.body));
}

// Las líneas con nombre de producto SÍ salen (es lo legítimo); el teléfono, el nombre de la clienta y
// el de quien recibe, no. Sin el nombre del producto la prueba no probaría nada.
function noPersonalData(text: string): void {
  expect(text).toContain('Sandalia Dorada');
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

async function secondPage(): Promise<void> {
  const mine = await signUpCustomer(app);
  await seedMany(mine, 25);

  const res = await list(mine.cookie, '?page=2').expect(200);

  expect(res.body.items).toHaveLength(5);
  expect(res.body).toMatchObject({ total: 25, page: 2 });
}

async function pageOutOfRange(): Promise<void> {
  const mine = await signUpCustomer(app);
  await seedMany(mine, 25);

  const zero = await list(mine.cookie, '?page=0').expect(422);
  const far = await list(mine.cookie, '?page=9').expect(200);

  expect(zero.body.issues.map((entry: { field: string }) => entry.field)).toEqual(['page']);
  expect(far.body).toMatchObject({ items: [], total: 25, page: 9 });
}

async function withoutSession(): Promise<void> {
  await request(app.getHttpServer()).get('/customer/orders').expect(401);
  await request(app.getHttpServer())
    .post('/customer/orders/claim')
    .send({ orderId: 'x' })
    .expect(401);
}

async function unvalidatedNumber(): Promise<void> {
  const mine = await signUpCustomer(app);
  const phone = '+59171234567';
  await db().query('UPDATE customer_accounts SET phone = $2 WHERE id = $1', [
    mine.account.id,
    phone,
  ]);
  await placeWeb(undefined, phone);

  const res = await list(mine.cookie).expect(200);

  expect(res.body).toMatchObject({ items: [], total: 0 });
}

function listCases(): void {
  it('OH «Two orders»: el más nuevo primero, sin datos personales', twoOrders);
  it('OH «Second page»: 5 pedidos y total 25', secondPage);
  it('OH «Page out of range»: page=0 da 422 y page=9 una lista vacía', pageOutOfRange);
  it('OH «Without a session»: 401', withoutSession);
  it('OH «Same number, not validated»: no trae pedidos ajenos', unvalidatedNumber);
}

describe('GET /customer/orders', listCases);

const linkOf = (cookie: string, orderId: string): request.Test =>
  request(app.getHttpServer())
    .get(`/customer/orders/${orderId}/account-link`)
    .set('Cookie', cookie);

async function linkWithoutAccount(): Promise<void> {
  const orderId = await placeWeb();
  const { cookie } = await signUpCustomer(app);

  const res = await linkOf(cookie, orderId).expect(200);

  expect(res.body).toEqual({ link: 'AVAILABLE' });
  expect(res.headers['cache-control']).toBe('no-store');
  expect(await accountOf(orderId)).toBeNull();
}

async function linkAlreadyMine(): Promise<void> {
  const { cookie } = await signUpCustomer(app);
  const orderId = await placeWeb(cookie);

  const res = await linkOf(cookie, orderId).expect(200);

  expect(res.body).toEqual({ link: 'MINE' });
}

async function linkThatCannotBeAdded(): Promise<void> {
  const owner = await signUpCustomer(app);
  const { cookie } = await signUpCustomer(app);
  const foreign = await placeWeb(owner.cookie);
  const staff = await postOrder(app, tokens.atencion, orderBody(variantId)).expect(202);

  const bodies = [];
  for (const orderId of [foreign, staff.body.id, randomUUID(), 'abc']) {
    bodies.push((await linkOf(cookie, orderId).expect(200)).body);
  }

  expect(bodies).toEqual(Array(4).fill({ link: 'NONE' }));
}

async function linkWithoutSession(): Promise<void> {
  const orderId = await placeWeb();

  await request(app.getHttpServer()).get(`/customer/orders/${orderId}/account-link`).expect(401);
}

describe('GET /customer/orders/:id/account-link', () => {
  it('COH «Order without an account»: AVAILABLE y sigue sin cuenta', linkWithoutAccount);
  it('COH «Order already mine»: MINE', linkAlreadyMine);
  it('COH «Order that cannot be added»: cuatro 200 con NONE', linkThatCannotBeAdded);
  it('COH «Question without a session»: 401', linkWithoutSession);
});

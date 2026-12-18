import { randomUUID } from 'node:crypto';
import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { signUpCustomer } from '../support/accounts.js';
import { resetCatalog, startApp } from '../support/http.js';
import { newKey } from '../support/orders-api.js';

const ENV = {
  ...{ WEB_ORDER_LIMIT: '6', WEB_ORDER_WINDOW_SECONDS: '600', TRUST_PROXY: 'loopback' },
  CUSTOMER_AUTH_LIMIT: '1000',
};

let app: INestApplication<App>;
let sku: string;
let variantId: string;
let phoneSequence = 0;

// Una app por caso: el almacén de límites es de cada app. Stock de sobra para 8 pedidos de un par.
beforeEach(async () => {
  app = await startApp({ env: ENV });
  await resetCatalog(app);
  sku = `LIM-${randomUUID().slice(0, 8).toUpperCase()}`;
  variantId = (await insertVariant(app.get(DataSource), { sku, productName: `P ${sku}` })).value;
  await app
    .get(DataSource)
    .query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 20)', [variantId]);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

// Un pedido válido de un teléfono nuevo; con `ip` manda `X-Forwarded-For` y con `cookie` la sesión
// de una clienta; sin ellas no manda nada.
function postOrder(ip?: string, cookie?: string) {
  const phone = `+5917${String(++phoneSequence).padStart(7, '0')}`;
  const req = request(app.getHttpServer()).post('/public/orders').set('Idempotency-Key', newKey());
  if (ip) req.set('X-Forwarded-For', ip);
  if (cookie) req.set('Cookie', cookie);
  return req.send({
    customer: { phone, name: 'Ana' },
    lines: [{ sku, units: 1 }],
    deliveryMode: 'PICKUP',
  });
}

const orderCount = async (): Promise<number> =>
  ((await app.get(DataSource).query('SELECT count(*)::int AS n FROM orders')) as { n: number }[])[0]
    ?.n as number;

async function exhaust(ip: string): Promise<void> {
  for (let sent = 1; sent <= 6; sent++) await postOrder(ip).expect(202);
}

async function seventhOrder(): Promise<void> {
  for (let sent = 1; sent <= 6; sent++) await postOrder('203.0.113.1').expect(202);

  await postOrder('203.0.113.1').expect(429);

  expect(await orderCount()).toBe(6);
}

async function differentIps(): Promise<void> {
  await exhaust('203.0.113.1');

  const res = await postOrder('203.0.113.2');

  expect(res.status).not.toBe(429);
}

async function separateQuotas(): Promise<void> {
  await exhaust('203.0.113.1');
  await postOrder('203.0.113.1').expect(429);

  const cart = await request(app.getHttpServer())
    .post('/public/carts')
    .set('X-Forwarded-For', '203.0.113.1')
    .send({ lines: [{ variantId, units: 1 }] });
  const login = await request(app.getHttpServer())
    .post('/auth/login')
    .set('X-Forwarded-For', '203.0.113.1')
    .send({ email: 'nadie@tienda.com', password: 'mala' });

  expect(cart.status).toBe(201);
  expect(login.status).not.toBe(429);
}

async function withoutIp(): Promise<void> {
  const warn = vi.spyOn(Logger.prototype, 'warn');
  for (let sent = 1; sent <= 7; sent++) {
    expect((await postOrder()).status).not.toBe(429);
  }

  const notices = warn.mock.calls.filter(([message]) => String(message).includes('sin IP'));
  expect(notices).toHaveLength(7);
}

async function signedInOnExhaustedIp(): Promise<void> {
  await exhaust('203.0.113.1');
  await postOrder('203.0.113.1').expect(429);
  const { cookie } = await signUpCustomer(app);

  await postOrder('203.0.113.1', cookie).expect(202);

  expect(await orderCount()).toBe(7);
}

async function signedInWithoutIp(): Promise<void> {
  const { cookie } = await signUpCustomer(app);
  const warn = vi.spyOn(Logger.prototype, 'warn');

  await postOrder(undefined, cookie).expect(202);

  const notices = warn.mock.calls.filter(([message]) => String(message).includes('sin IP'));
  expect(notices).toHaveLength(0);
}

const readOrder = (ip: string) =>
  request(app.getHttpServer()).get(`/public/orders/${randomUUID()}`).set('X-Forwarded-For', ip);

async function ipv6OfOneNetwork(): Promise<void> {
  for (let read = 1; read <= 120; read++) {
    expect((await readOrder(`2001:db8:1:2::${read.toString(16)}`)).status).not.toBe(429);
  }

  await readOrder('2001:db8:1:2:ffff::1').expect(429);

  await readOrder('2001:db8:1:3::1').expect(404);
}

describe('GET /public/orders/:id: límite por red IPv6', () => {
  it(
    'WC «IPv6 addresses of one network»: la lectura 121 de una /64 da 429',
    ipv6OfOneNetwork,
    60_000
  );
});

describe('POST /public/orders: límites por IP', () => {
  it('WC «Seventh order in the window»: el séptimo da 429 y hay 6 pedidos', seventhOrder);
  it('WC «Different IPs»: otra IP no recibe 429', differentIps);
  it('WC «Separate quotas»: carritos e inicio de sesión no comparten el cupo', separateQuotas);
  it('WC «Order without the customer IP»: 7 pedidos sin 429 y 7 avisos', withoutIp);
  it('WC «Signed-in order on an exhausted IP»: se procesa', signedInOnExhaustedIp);
  it('WC «Signed-in order without the customer IP»: se procesa sin aviso', signedInWithoutIp);
});

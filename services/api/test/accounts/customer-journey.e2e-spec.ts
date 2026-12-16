import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { OPEN_CUSTOMER_LIMITS, saveProfile, signUpCustomer } from '../support/accounts.js';
import { call, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';

const PHONE = '+59171234567';
const NEW_PHONE = '+59179990000';
const PERSONAL = [PHONE, '71234567', NEW_PHONE, 'Ana Quispe Rojas'];

let app: INestApplication<App>;
let tokens: StaffTokens;
let sku: string;

beforeAll(async () => {
  const env = { ...OPEN_CUSTOMER_LIMITS, WEB_ORDER_LIMIT: '1000' };
  app = await startApp({ env });
  tokens = await seedTokens(app);
  sku = `JR-${randomUUID().slice(0, 8).toUpperCase()}`;
  const variant = await insertVariant(app.get(DataSource), { sku, productName: `Viaje ${sku}` });
  await app
    .get(DataSource)
    .query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 50)', [variant.value]);
});

afterAll(async () => {
  await app.close();
});

// Un pedido web de un par; con `cookie` es de esa cuenta y sin ella queda sin cuenta.
async function placeOrder(cookie?: string): Promise<string> {
  const req = request(app.getHttpServer()).post('/public/orders').set('Idempotency-Key', newKey());
  if (cookie) req.set('Cookie', cookie);
  const customer = { phone: PHONE, name: 'Ana Quispe Rojas' };
  const res = await req.send({ customer, lines: [{ sku, units: 1 }], deliveryMode: 'PICKUP' });
  expect(res.status).toBe(202);
  return res.body.id as string;
}

const orders = (cookie: string): request.Test =>
  request(app.getHttpServer()).get('/customer/orders').set('Cookie', cookie);

const idsOf = (res: request.Response): string[] =>
  res.body.items.map((item: { id: string }) => item.id);

function noPersonalData(res: request.Response): void {
  const text = JSON.stringify(res.body);
  for (const secret of PERSONAL) expect(text).not.toContain(secret);
}

// El flujo de una clienta de punta a punta con la API real, en un solo caso porque cada paso
// depende del anterior (D3, D5, D11).
describe('flujo completo de una clienta', () => {
  it('pide sin cuenta, la crea, reclama, completa el perfil y el equipo valida su número', async () => {
    const first = await placeOrder();
    const { account, cookie } = await signUpCustomer(app);

    await request(app.getHttpServer())
      .post('/customer/orders/claim')
      .set('Cookie', cookie)
      .send({ orderId: first })
      .expect(200);
    await saveProfile(app, cookie, { name: 'Ana Quispe Rojas', phone: PHONE });
    const second = await placeOrder(cookie);
    await call(
      app,
      'post',
      `/customer-accounts/${account.id}/whatsapp-validation`,
      tokens.atencion
    ).expect(200);

    const res = await orders(cookie).expect(200);

    expect(idsOf(res)).toEqual([second, first]);
    expect(res.body.total).toBe(2);
    noPersonalData(res);

    await changeNumberAndLeave(cookie, [second, first]);
  });
});

// CA «Change a validated WhatsApp»: los dos pedidos siguen; después sale y la lista da 401.
async function changeNumberAndLeave(cookie: string, ids: string[]): Promise<void> {
  const changed = await saveProfile(app, cookie, { phone: NEW_PHONE });
  expect(changed).toMatchObject({ phone: NEW_PHONE, phoneValidated: false });
  expect(idsOf(await orders(cookie).expect(200))).toEqual(ids);

  await request(app.getHttpServer())
    .post('/customer/auth/logout')
    .set('Cookie', cookie)
    .expect(204);

  await orders(cookie).expect(401);
}

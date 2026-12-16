import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import {
  customerCookie,
  OPEN_CUSTOMER_LIMITS,
  setCookiesOf,
  signUpCustomer,
} from '../support/accounts.js';
import { startApp } from '../support/http.js';
import { type OidcIssuer, type OidcLogin, startOidcIssuer } from '../support/oidc-issuer.js';
import { seedAccountOrder } from '../orders/orders-sql.js';
import { insertReset, truncateAccounts } from './accounts-sql.js';

const LUZ: OidcLogin = { sub: 'g-luz', email: 'luz@gmail.com', emailVerified: true, name: 'Luz' };
const ELEVEN_MINUTES = 11 * 60_000;

let app: INestApplication<App>;
let db: DataSource;
let issuer: OidcIssuer;
const clock = new FakeClock();

beforeAll(async () => {
  issuer = await startOidcIssuer();
  issuer.setNow(() => clock.now().getTime());
  const env = {
    ...OPEN_CUSTOMER_LIMITS,
    ...{ GOOGLE_CLIENT_ID: 'cliente-de-prueba', GOOGLE_CLIENT_SECRET: 'secreto-de-prueba' },
    GOOGLE_ISSUER: issuer.issuer,
  };
  app = await startApp({ env, overrides: [{ token: CLOCK, useValue: clock }] });
  db = app.get(DataSource);
});

beforeEach(async () => {
  await truncateAccounts(db);
});

afterAll(async () => {
  await app.close();
  await issuer.close();
});

interface Started {
  // `oidc_tx=<valor>`, la cookie de la transacción del navegador que empezó.
  tx: string;
  // La consulta con que Google vuelve a la tienda (`code`, `state`, `iss` o `error`).
  query: string;
}

// Empieza la entrada, sigue la `url` hasta el emisor de prueba y recoge a dónde vuelve.
async function startGoogle(person: OidcLogin | 'cancel'): Promise<Started> {
  if (person === 'cancel') issuer.cancelNext();
  else issuer.nextLogin(person);
  const start = await request(app.getHttpServer()).get('/customer/auth/google/login').expect(200);
  const tx = setCookiesOf(start).find((cookie) => cookie.startsWith('oidc_tx='));
  const authorized = await fetch(start.body.url as string, { redirect: 'manual' });
  const back = new URL(authorized.headers.get('location') as string);
  return { tx: (tx as string).split(';')[0] as string, query: back.search };
}

const finish = (started: Started, query = started.query): request.Test =>
  request(app.getHttpServer())
    .get(`/customer/auth/google/callback${query}`)
    .set('Cookie', started.tx);

// La entrada completa con esa persona; falla si el regreso no responde `status`.
async function viaGoogle(person: OidcLogin, status = 200): Promise<request.Response> {
  return finish(await startGoogle(person)).expect(status);
}

const accounts = (): Promise<Record<string, unknown>[]> =>
  db.query('SELECT * FROM customer_accounts ORDER BY created_at');

const meWith = (cookie: string): request.Test =>
  request(app.getHttpServer()).get('/customer/me').set('Cookie', cookie);

function signInCases(): void {
  // CA «First sign-in with Google»
  it('crea la cuenta con el correo verificado y el nombre de Google, y abre la sesión', async () => {
    const res = await viaGoogle(LUZ);

    expect(res.body.account).toMatchObject({
      ...{ email: 'luz@gmail.com', name: 'Luz', phone: null, hasGoogle: true },
      ...{ hasPassword: false, profileComplete: false },
    });
    await meWith(customerCookie(res)).expect(200);
    expect((await accounts())[0]).toMatchObject({ email: 'luz@gmail.com' });
    expect((await accounts())[0]?.['email_verified_at']).toBeInstanceOf(Date);
  });

  // CA «Returning with Google»
  it('la misma persona vuelve y abre la cuenta que ya existe', async () => {
    const first = await viaGoogle(LUZ, 200);

    const again = await viaGoogle(LUZ, 200);

    expect(again.body.account.id).toBe(first.body.account.id);
    expect(await accounts()).toHaveLength(1);
  });
}

async function accountWithPassword(email: string): Promise<{ id: string; cookie: string }> {
  const { account, cookie } = await signUpCustomer(app, { email });
  await request(app.getHttpServer())
    .patch('/customer/me')
    .set('Cookie', cookie)
    .send({ name: 'Ana', phone: '+59171234567' })
    .expect(200);
  return { id: account.id, cookie };
}

function linkCases(): void {
  // CA «Google for a verified email»
  it('un Google nuevo del mismo correo verificado se suma sin quitar contraseña ni WhatsApp', async () => {
    const mine = await accountWithPassword('ana@gmail.com');
    await db.query('UPDATE customer_accounts SET email_verified_at = now() WHERE id = $1', [
      mine.id,
    ]);

    const res = await viaGoogle({ ...LUZ, sub: 'g-ana', email: 'ana@gmail.com' }, 200);

    expect(res.body.account).toMatchObject({
      ...{ id: mine.id, hasGoogle: true, hasPassword: true, phone: '+59171234567' },
    });
    expect(await accounts()).toHaveLength(1);
  });
}

function takeOverCases(): void {
  // CA «Someone registered her email first»
  it('Google gana sobre una cuenta con contraseña sin verificar y conserva lo suyo', async () => {
    const mine = await accountWithPassword('ana@gmail.com');
    await insertReset(db, mine.id);
    await request(app.getHttpServer())
      .put('/customer/cart')
      .set('Cookie', mine.cookie)
      .send({ lines: [{ slug: 'sandalia', sku: 'SAN-37', units: 1 }] })
      .expect(200);
    const order = await seedAccountOrder(db, { accountId: mine.id, status: 'PAID' });

    const res = await viaGoogle({ ...LUZ, sub: 'g-ana', email: 'ana@gmail.com' }, 200);

    expect(res.body.account).toMatchObject({
      ...{ id: mine.id, hasGoogle: true, hasPassword: false, phone: null },
    });
    await meWith(mine.cookie).expect(401);
    await afterTakeOver(mine.id, order.id, customerCookie(res));
  });
}

// Lo que sigue en pie después de que Google se queda con la cuenta.
async function afterTakeOver(accountId: string, orderId: string, cookie: string): Promise<void> {
  const cart = await request(app.getHttpServer()).get('/customer/cart').set('Cookie', cookie);
  const unused = await db.query(
    'SELECT 1 FROM customer_password_resets WHERE account_id = $1 AND used_at IS NULL',
    [accountId]
  );
  const orders = await db.query('SELECT account_id FROM orders WHERE id = $1', [orderId]);
  expect(cart.body.lines).toHaveLength(1);
  expect(unused).toHaveLength(0);
  expect(orders).toEqual([{ account_id: accountId }]);
  expect((await accounts())[0]).toMatchObject({ phone: null, phone_validated_at: null });
}

function refusedCases(): void {
  // CA «Google email not verified»
  it('con el correo sin verificar el regreso da 403 y no crea ni cambia cuentas', async () => {
    const res = await viaGoogle({ ...LUZ, emailVerified: false }, 403);

    expect(setCookiesOf(res).some((cookie) => cookie.startsWith('clic_customer_sid='))).toBe(false);
    expect(await accounts()).toHaveLength(0);
  });

  // CA «Customer cancels at Google»
  it('si la clienta cancela en Google el regreso da 400, sin cuenta ni sesión', async () => {
    const res = await finish(await startGoogle('cancel')).expect(400);

    expect(setCookiesOf(res).some((cookie) => cookie.startsWith('clic_customer_sid='))).toBe(false);
    expect(await accounts()).toHaveLength(0);
  });

  // CA «Forged state»
  it('un estado que no corresponde a la cookie de transacción da 400', async () => {
    const started = await startGoogle(LUZ);

    await finish(started, '?code=falso&state=estado-falsificado').expect(400);

    expect(await accounts()).toHaveLength(0);
  });
}

function replayCases(): void {
  // CA «Repeated return»
  it('el mismo regreso presentado otra vez da 400 y no abre otra sesión', async () => {
    const started = await startGoogle(LUZ);
    await finish(started).expect(200);

    await finish(started).expect(400);

    const sessions = await db.query('SELECT 1 FROM customer_sessions');
    expect(sessions).toHaveLength(1);
  });

  // CA «What is stored from Google»
  it('la base guarda el correo y el identificador de Google, y ninguna foto ni token', async () => {
    await viaGoogle(LUZ, 200);

    const [row] = await accounts();

    expect(row).toMatchObject({ email: 'luz@gmail.com', google_subject: 'g-luz' });
    expect(Object.keys(row as object).join(' ')).not.toMatch(/picture|photo|token/i);
    expect(JSON.stringify(row)).not.toMatch(/access_token|id_token|https?:\/\//);
    expect(await db.query('SELECT 1 FROM customer_oidc_logins')).toHaveLength(0);
  });

  // CA «Expired Google login»
  it('un regreso 11 minutos después da 400 y no abre sesión', async () => {
    const started = await startGoogle(LUZ);
    clock.advance(ELEVEN_MINUTES);

    await finish(started).expect(400);

    expect(await accounts()).toHaveLength(0);
    expect(await db.query('SELECT 1 FROM customer_sessions')).toHaveLength(0);
  });
}

describe('Google de punta a punta', () => {
  signInCases();
  linkCases();
  takeOverCases();
  refusedCases();
  replayCases();
});

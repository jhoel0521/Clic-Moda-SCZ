import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { EMAIL_TAKEN_MESSAGE } from '../../src/accounts/domain/errors/account.errors.js';
import {
  CUSTOMER_PASSWORD,
  customerCookie,
  customerSetCookie,
  loginCustomer,
  OPEN_CUSTOMER_LIMITS,
  signUpCustomer,
} from '../support/accounts.js';
import { startApp } from '../support/http.js';
import { countRows, truncateAccounts } from './accounts-sql.js';

const WRONG_MESSAGE = 'El correo o la contraseña no coinciden';

const signup = (app: INestApplication<App>, email: string, password = CUSTOMER_PASSWORD) =>
  request(app.getHttpServer()).post('/customer/auth/signup').send({ email, password });

const login = (app: INestApplication<App>, email: string, password = CUSTOMER_PASSWORD) =>
  request(app.getHttpServer()).post('/customer/auth/login').send({ email, password });

const accountRows = async (db: DataSource): Promise<number> =>
  Number((await db.query('SELECT count(*)::int AS n FROM customer_accounts'))[0].n);

// Una app por grupo: cada una tiene sus propios contadores de límites.
function useApp(env: Record<string, string>) {
  const holder = {} as { app: INestApplication<App>; db: DataSource };
  beforeAll(async () => {
    holder.app = await startApp({ env });
    holder.db = holder.app.get(DataSource);
  });
  beforeEach(async () => {
    await truncateAccounts(holder.db);
  });
  afterAll(async () => {
    await holder.app.close();
  });
  return holder;
}

function signUpCases(world: ReturnType<typeof useApp>): void {
  // CA «New account»
  it('crea la cuenta: 201, la cuenta sin hash y la cookie de sesión HttpOnly', async () => {
    const res = await signup(world.app, 'ana@correo.bo', 'clave-de-ana').expect(201);

    expect(res.body).toEqual({
      ...{ id: expect.any(String), email: 'ana@correo.bo', name: null, phone: null },
      ...{ phoneValidated: false, hasPassword: true, hasGoogle: false, profileComplete: false },
    });
    expect(customerSetCookie(res)).toMatch(/HttpOnly/i);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(res.body)).not.toMatch(/hash|clave-de-ana/);
  });

  it('un correo con mayúsculas y espacios se guarda normalizado y bloquea al segundo', async () => {
    await signup(world.app, ' Ana@Correo.BO ').expect(201);

    await signup(world.app, 'ana@correo.bo').expect(422);

    const rows: { email: string }[] = await world.db.query('SELECT email FROM customer_accounts');
    expect(rows).toEqual([{ email: 'ana@correo.bo' }]);
  });
}

function signUpFailureCases(world: ReturnType<typeof useApp>): void {
  // CA «Email already has an account»
  it('un correo con cuenta da 422 en `email` y no crea otra', async () => {
    await signup(world.app, 'ana@correo.bo').expect(201);

    const res = await signup(world.app, 'ana@correo.bo').expect(422);

    expect(res.body.issues).toEqual([{ field: 'email', message: EMAIL_TAKEN_MESSAGE }]);
    expect(await accountRows(world.db)).toBe(1);
  });

  it('un texto que no es correo y una contraseña corta dan un problema por campo', async () => {
    const res = await signup(world.app, 'ana-correo', '1234567').expect(422);

    const fields = res.body.issues.map((issue: { field: string }) => issue.field);
    expect(fields.sort()).toEqual(['email', 'password']);
    expect(await accountRows(world.db)).toBe(0);
  });

  // CA «Two sign-ups at once»
  it('dos registros a la vez con el mismo correo: un 201 y un 422', async () => {
    const calls = [signup(world.app, 'ana@correo.bo'), signup(world.app, 'ana@correo.bo')];

    const statuses = (await Promise.all(calls)).map((res) => res.status).sort((a, b) => a - b);

    expect(statuses).toEqual([201, 422]);
    expect(await accountRows(world.db)).toBe(1);
  });
}

function signInCases(world: ReturnType<typeof useApp>): void {
  // CA «Right password»
  it('con la contraseña correcta: 200, la cuenta y la cookie de sesión', async () => {
    const { account } = await signUpCustomer(world.app, { email: 'ana@correo.bo' });

    const res = await login(world.app, ' ANA@correo.bo ').expect(200);

    expect(res.body).toEqual(account);
    expect(customerCookie(res)).toMatch(/^clic_customer_sid=.+/);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  // CA «Unknown email and wrong password look the same»
  it('correo sin cuenta y contraseña errada dan el mismo 401', async () => {
    await signUpCustomer(world.app, { email: 'ana@correo.bo' });

    const unknown = await login(world.app, 'nadie@correo.bo').expect(401);
    const wrong = await login(world.app, 'ana@correo.bo', 'otra-clave-123').expect(401);

    expect(unknown.body).toEqual(wrong.body);
    expect(wrong.body).toMatchObject({ error: 'INVALID_CREDENTIALS', message: WRONG_MESSAGE });
  });

  it('una cuenta de Google sin contraseña recibe el mismo 401', async () => {
    const { account } = await signUpCustomer(world.app, { email: 'luz@gmail.com' });
    await world.db.query(
      "UPDATE customer_accounts SET password_hash = NULL, google_subject = 'sub-luz' WHERE id = $1",
      [account.id]
    );

    const res = await login(world.app, 'luz@gmail.com').expect(401);

    expect(res.body.message).toBe(WRONG_MESSAGE);
  });
}

function signOutCases(world: ReturnType<typeof useApp>): void {
  // CA «Sign out»
  it('al salir, `customer_sessions` ya no tiene la sesión de esa cookie', async () => {
    const { account, cookie } = await signUpCustomer(world.app);
    const sessions = () => countRows(world.db, 'customer_sessions', 'user_id', account.id);
    expect(await sessions()).toBe(1);

    await request(world.app.getHttpServer())
      .post('/customer/auth/logout')
      .set('Cookie', cookie)
      .expect(204);

    expect(await sessions()).toBe(0);
  });

  it('salir sin sesión también responde 204', async () => {
    await request(world.app.getHttpServer()).post('/customer/auth/logout').expect(204);
  });
}

const logoutAll = (app: INestApplication<App>, cookie?: string): request.Test => {
  const req = request(app.getHttpServer()).post('/customer/auth/logout/all');
  return cookie ? req.set('Cookie', cookie) : req;
};

const meStatus = async (app: INestApplication<App>, cookie: string): Promise<number> =>
  (await request(app.getHttpServer()).get('/customer/me').set('Cookie', cookie)).status;

function signOutEverywhereCases(world: ReturnType<typeof useApp>): void {
  // CA «Customer lost her phone»
  it('con dos teléfonos abiertos, salir de todos da 204 y las dos cookies dejan de valer', async () => {
    const first = await signUpCustomer(world.app, { email: 'ana@correo.bo' });
    const second = await loginCustomer(world.app, 'ana@correo.bo');
    expect(await meStatus(world.app, second.cookie)).toBe(200);

    const res = await logoutAll(world.app, first.cookie).expect(204);

    expect(res.headers['cache-control']).toBe('no-store');
    expect(await meStatus(world.app, first.cookie)).toBe(401);
    expect(await meStatus(world.app, second.cookie)).toBe(401);
    expect(await countRows(world.db, 'customer_sessions', 'user_id', first.account.id)).toBe(0);
  });
}

function signOutEverywhereOthersCases(world: ReturnType<typeof useApp>): void {
  // CA «Account that signs in with Google»
  it('una cuenta de Google sin contraseña también cierra todas sus sesiones con 204', async () => {
    const { account, cookie } = await signUpCustomer(world.app, { email: 'luz@gmail.com' });
    await world.db.query(
      "UPDATE customer_accounts SET password_hash = NULL, google_subject = 'sub-luz' WHERE id = $1",
      [account.id]
    );

    await logoutAll(world.app, cookie).expect(204);

    expect(await meStatus(world.app, cookie)).toBe(401);
    expect(await countRows(world.db, 'customer_sessions', 'user_id', account.id)).toBe(0);
  });

  // CA «Another account»
  it('la sesión de otra clienta sigue abierta', async () => {
    const ana = await signUpCustomer(world.app, { email: 'ana@correo.bo' });
    const bea = await signUpCustomer(world.app, { email: 'bea@correo.bo' });

    await logoutAll(world.app, ana.cookie).expect(204);

    expect(await meStatus(world.app, bea.cookie)).toBe(200);
  });

  it('sin sesión, o con una cookie inventada, responde 401', async () => {
    await logoutAll(world.app).expect(401);
    await logoutAll(world.app, `clic_customer_sid=${'a'.repeat(43)}`).expect(401);
  });
}

describe('registro, entrada y salida', () => {
  const world = useApp(OPEN_CUSTOMER_LIMITS);
  signUpCases(world);
  signUpFailureCases(world);
  signInCases(world);
  signOutCases(world);
  signOutEverywhereCases(world);
  signOutEverywhereOthersCases(world);
});

// Contadores propios: el cupo de la IP se sube para ver solo el cupo por correo.
function emailLimitCases(world: ReturnType<typeof useApp>): void {
  // CA «Eleventh attempt for one email»
  it('el intento 11 del mismo correo da 429 aunque la contraseña sea correcta', async () => {
    await signUpCustomer(world.app, { email: 'ana@correo.bo' });
    for (let attempt = 0; attempt < 10; attempt++)
      await login(world.app, 'ana@correo.bo').expect(200);

    await login(world.app, 'ana@correo.bo').expect(429);
  });

  // CA «Other emails are not affected»
  it('otro correo todavía puede entrar cuando uno agotó su cupo', async () => {
    await signUpCustomer(world.app, { email: 'beta@correo.bo' });
    await signUpCustomer(world.app, { email: 'gama@correo.bo' });
    for (let attempt = 0; attempt < 10; attempt++) await login(world.app, 'beta@correo.bo');
    await login(world.app, 'beta@correo.bo').expect(429);

    await login(world.app, 'gama@correo.bo').expect(200);
  });

  // CA «Text that is not an email»
  it('11 intentos con `x` como correo no dan 429: solo cuentan en el cupo de la IP', async () => {
    for (let attempt = 0; attempt < 11; attempt++) await login(world.app, 'x').expect(401);
  });
}

describe('límite por correo', () => {
  emailLimitCases(useApp({ CUSTOMER_AUTH_LIMIT: '1000' }));
});

describe('límite por IP', () => {
  const world = useApp({ CUSTOMER_LOGIN_LIMIT: '1000' });

  // CA «Thirty-first attempt from one IP»
  it('el intento 31 de la misma IP con correos distintos da 429', async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      await signup(world.app, `cuenta-${String(attempt)}@correo.bo`).expect(201);
    }

    await signup(world.app, 'cuenta-30@correo.bo').expect(429);
    await login(world.app, 'cuenta-0@correo.bo').expect(429);
  });
});

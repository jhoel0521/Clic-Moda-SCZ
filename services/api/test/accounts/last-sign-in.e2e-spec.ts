import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { RunRetentionUseCase } from '../../src/privacy/application/use-cases/run-retention.use-case.js';
import {
  CUSTOMER_PASSWORD,
  loginCustomer,
  OPEN_CUSTOMER_LIMITS,
  signUpCustomer,
} from '../support/accounts.js';
import { startApp } from '../support/http.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ env: OPEN_CUSTOMER_LIMITS });
});

afterAll(async () => {
  await app.close();
});

const db = (): DataSource => app.get(DataSource);

// Segundos entre la base y el último ingreso de la cuenta.
async function ageOfLastSignIn(accountId: string): Promise<number> {
  const rows: { age: number }[] = await db().query(
    `SELECT extract(epoch FROM (now() - last_sign_in_at))::float AS age
     FROM customer_accounts WHERE id = $1`,
    [accountId]
  );
  return rows[0].age;
}

async function setLastSignInDaysAgo(accountId: string, days: number): Promise<void> {
  await db().query(
    `UPDATE customer_accounts SET last_sign_in_at = now() - ($2 * interval '1 day') WHERE id = $1`,
    [accountId, days]
  );
}

describe('Cada entrada anota el último ingreso de la cuenta', () => {
  // DR «Sign-in updates the last use»
  it('entrar con la contraseña lo deja a menos de un minuto de ahora', async () => {
    const { account } = await signUpCustomer(app);
    await setLastSignInDaysAgo(account.id, 100);
    expect(await ageOfLastSignIn(account.id)).toBeGreaterThan(99 * 86_400);

    await loginCustomer(app, account.email, CUSTOMER_PASSWORD);

    expect(await ageOfLastSignIn(account.id)).toBeLessThan(60);
  });

  it('registrarse también lo anota', async () => {
    const { account } = await signUpCustomer(app);

    expect(await ageOfLastSignIn(account.id)).toBeLessThan(60);
  });
});

// Abre `GET /customer/me` con la cookie: es un uso de la sesión.
const visit = (cookie: string): request.Test =>
  request(app.getHttpServer()).get('/customer/me').set('Cookie', cookie);

// Deja la cuenta y su sesión como si se hubieran usado por última vez hace tanto tiempo.
async function ageSession(accountId: string, signedInDays: number, idleHours: number) {
  await setLastSignInDaysAgo(accountId, signedInDays);
  await db().query(
    `UPDATE customer_sessions SET last_active_at = now() - ($2 * interval '1 hour')
     WHERE user_id = $1`,
    [accountId, idleHours]
  );
}

async function lastSignInOf(accountId: string): Promise<number> {
  const rows: { at: Date }[] = await db().query(
    'SELECT last_sign_in_at AS at FROM customer_accounts WHERE id = $1',
    [accountId]
  );
  return rows[0].at.getTime();
}

function usingSessionCases(): void {
  // DR «Using an open session»
  it('abrir la cuenta con una sesión de hace 3 meses deja el último uso a menos de un minuto', async () => {
    const { account, cookie } = await signUpCustomer(app);
    await ageSession(account.id, 90, 90 * 24);

    await visit(cookie).expect(200);

    expect(await ageOfLastSignIn(account.id)).toBeLessThan(60);
  });

  it('dos usos seguidos en la misma hora no cambian la hora guardada', async () => {
    const { account, cookie } = await signUpCustomer(app);
    await ageSession(account.id, 100, 2);
    await visit(cookie).expect(200);
    const stored = await lastSignInOf(account.id);

    await visit(cookie).expect(200);

    expect(await lastSignInOf(account.id)).toBe(stored);
  });
}

describe('Usar la sesión anota el último uso de la cuenta', usingSessionCases);

const apply = () => app.get(RunRetentionUseCase).execute({ mode: 'APPLY', trigger: 'CLI' });

const accountExists = async (accountId: string): Promise<boolean> =>
  (await db().query('SELECT 1 FROM customer_accounts WHERE id = $1', [accountId])).length > 0;

function retentionCases(): void {
  // DR «Signed in long ago but still in use»
  it('la cuenta que entró hace 400 días pero se usa hoy sigue; la que no, se borra', async () => {
    const used = await signUpCustomer(app);
    const unused = await signUpCustomer(app);
    await ageSession(used.account.id, 400, 2);
    await ageSession(unused.account.id, 400, 2);

    await visit(used.cookie).expect(200);
    await apply();

    expect(await accountExists(used.account.id)).toBe(true);
    expect(await accountExists(unused.account.id)).toBe(false);
  });
}

describe('El borrado por plazo cuenta desde el último uso', retentionCases);

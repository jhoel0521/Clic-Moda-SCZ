import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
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

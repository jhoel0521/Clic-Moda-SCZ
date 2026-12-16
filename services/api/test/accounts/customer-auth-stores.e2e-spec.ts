import { randomUUID } from 'node:crypto';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { DataSource } from 'typeorm';
import { newDataSource } from '../inventory/legacy-migrations.js';
import {
  MAX_PENDING_GOOGLE_LOGINS,
  TypeOrmCustomerOidcStateStore,
} from '../../src/accounts/infrastructure/persistence/typeorm-customer-oidc-state.store.js';
import { TypeOrmCustomerSessionStore } from '../../src/accounts/infrastructure/persistence/typeorm-customer-session.store.js';

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await db.destroy();
});

// Cada caso parte de las dos tablas vacías.
const cases = authenticationStoreContract(
  async () => {
    await db.query('TRUNCATE customer_sessions, customer_oidc_logins');
    return {
      sessions: new TypeOrmCustomerSessionStore(db),
      oidcStates: new TypeOrmCustomerOidcStateStore(db),
    };
  },
  {
    contracts: ['sessions', 'oidcStates'],
    concurrent: true,
    maxPending: MAX_PENDING_GOOGLE_LOGINS,
  }
);

describe('almacenes de sesión y de Google de clientas (suite del paquete)', () => {
  for (const c of cases) it(c.name, () => c.run());
});

const FAIL_FUNCTION = `CREATE FUNCTION fail_sign_in() RETURNS trigger AS $$
  BEGIN RAISE EXCEPTION 'falla de prueba'; END $$ LANGUAGE plpgsql`;
const FAIL_TRIGGER = `CREATE TRIGGER tr_fail_sign_in BEFORE UPDATE ON customer_accounts
  FOR EACH ROW EXECUTE FUNCTION fail_sign_in()`;

async function insertAccount(): Promise<string> {
  const id = randomUUID();
  await db.query('INSERT INTO customer_accounts (id, email) VALUES ($1, $2)', [
    id,
    `${id}@pruebas.example.bo`,
  ]);
  return id;
}

function sessionRecord(userId: string) {
  const now = new Date();
  return {
    ...{ id: randomUUID(), userId, createdAt: now, lastActiveAt: now },
    expiresAt: new Date(now.getTime() + 3_600_000),
  };
}

describe('crear una sesión anota el último ingreso en la misma transacción', () => {
  afterEach(async () => {
    await db.query('DROP TRIGGER IF EXISTS tr_fail_sign_in ON customer_accounts');
    await db.query('DROP FUNCTION IF EXISTS fail_sign_in()');
  });

  it('si el UPDATE de la cuenta falla, createSession falla y no queda la sesión', async () => {
    const userId = await insertAccount();
    await db.query(FAIL_FUNCTION);
    await db.query(FAIL_TRIGGER);
    const record = sessionRecord(userId);

    await expect(new TypeOrmCustomerSessionStore(db).createSession(record)).rejects.toThrow(
      'falla de prueba'
    );

    const rows: unknown[] = await db.query('SELECT 1 FROM customer_sessions WHERE id = $1', [
      record.id,
    ]);
    expect(rows).toHaveLength(0);
  });
});

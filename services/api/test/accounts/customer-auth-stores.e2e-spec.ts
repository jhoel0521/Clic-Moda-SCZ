import { randomUUID } from 'node:crypto';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { DataSource } from 'typeorm';
import { newDataSource } from '../inventory/legacy-migrations.js';
import {
  MAX_PENDING_GOOGLE_LOGINS,
  TypeOrmCustomerOidcStateStore,
} from '../../src/accounts/infrastructure/persistence/typeorm-customer-oidc-state.store.js';
import { TypeOrmCustomerAccountsRepository } from '../../src/accounts/infrastructure/persistence/typeorm-customer-accounts.repository.js';
import { TypeOrmCustomerSessionStore } from '../../src/accounts/infrastructure/persistence/typeorm-customer-session.store.js';
import { TypeOrmPasswordResetsRepository } from '../../src/accounts/infrastructure/persistence/typeorm-password-resets.repository.js';
import { insertReset } from './accounts-sql.js';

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

const DAY_MS = 86_400_000;
const ROUNDS = 20;
const TOUCHES_PER_ROUND = 3;

// Una sesión de la cuenta cuyo último uso fue hace `idleDays` días y que no vence en años.
async function insertIdleSession(userId: string, idleDays: number): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO customer_sessions (id, user_id, created_at, expires_at, last_active_at)
     VALUES ($1, $2, now() - interval '400 days', now() + interval '36000 days',
       now() - ($3 * interval '1 day'))`,
    [id, userId, idleDays]
  );
  return id;
}

const sessionExists = async (id: string): Promise<boolean> =>
  (await db.query('SELECT 1 FROM customer_sessions WHERE id = $1', [id])).length > 0;

const lastActiveOf = async (id: string): Promise<number> => {
  const rows: { at: Date }[] = await db.query(
    'SELECT last_active_at AS at FROM customer_sessions WHERE id = $1',
    [id]
  );
  return rows[0].at.getTime();
};

function idleSessionCases(): void {
  it('abrir una sesión borra las que llevan más de 365 días sin uso y deja las demás', async () => {
    await db.query('TRUNCATE customer_sessions');
    const userId = await insertAccount();
    const stale = await insertIdleSession(userId, 366);
    const recent = await insertIdleSession(userId, 364);

    await new TypeOrmCustomerSessionStore(db).createSession(sessionRecord(userId));

    expect(await sessionExists(stale)).toBe(false);
    expect(await sessionExists(recent)).toBe(true);
  });

  it('usar la sesión de una cuenta que ya no existe no falla y mueve su hora', async () => {
    const userId = await insertAccount();
    const record = sessionRecord(userId);
    const store = new TypeOrmCustomerSessionStore(db);
    await store.createSession({ ...record, lastActiveAt: new Date(Date.now() - DAY_MS) });
    await db.query('DELETE FROM customer_accounts WHERE id = $1', [userId]);

    await store.touchSession(record.id, record.lastActiveAt);

    expect(await lastActiveOf(record.id)).toBe(record.lastActiveAt.getTime());
  });
}

describe('sesiones de clientas: plazo sin uso y cuentas que ya no existen', idleSessionCases);

// Una cuenta con su sesión de ayer y un enlace de contraseña listo para usar.
async function roundSetup(): Promise<{ accountId: string; sessionId: string; tokenHash: string }> {
  const accountId = await insertAccount();
  const sessionId = await insertIdleSession(accountId, 1);
  return { accountId, sessionId, tokenHash: await insertReset(db, accountId) };
}

// Espera `turns` vueltas del ciclo de eventos: reparte los choques entre las dos operaciones.
async function later<T>(turns: number, run: () => Promise<T>): Promise<T> {
  for (let turn = 0; turn < turns; turn++) await new Promise((r) => setImmediate(r));
  return run();
}

async function expectRoundClean(
  accountId: string,
  results: PromiseSettledResult<unknown>[]
): Promise<void> {
  expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
  const rows: { n: number }[] = await db.query(
    'SELECT count(*)::int AS n FROM customer_sessions WHERE user_id = $1',
    [accountId]
  );
  expect(rows[0].n).toBe(0);
}

const touchMany = (store: TypeOrmCustomerSessionStore, sessionId: string, round: number) =>
  Array.from({ length: TOUCHES_PER_ROUND }, (_, i) =>
    later((round + i) % 3, () => store.touchSession(sessionId, new Date()))
  );

async function touchDuringReset(round: number): Promise<void> {
  const { accountId, sessionId, tokenHash } = await roundSetup();
  const store = new TypeOrmCustomerSessionStore(db);
  const resets = new TypeOrmPasswordResetsRepository(db);
  const consume = later(round % 3, () =>
    resets.consume({ tokenHash, passwordHash: 'hash-nuevo', now: new Date() })
  );

  const results = await Promise.allSettled([...touchMany(store, sessionId, round), consume]);

  await expectRoundClean(accountId, results);
}

async function touchDuringGoogle(round: number): Promise<void> {
  const { accountId, sessionId } = await roundSetup();
  const store = new TypeOrmCustomerSessionStore(db);
  const accounts = new TypeOrmCustomerAccountsRepository(db);
  const takeOver = later(round % 3, () =>
    accounts.takeOverForGoogle(accountId, `sub-${accountId}`, new Date())
  );

  const results = await Promise.allSettled([...touchMany(store, sessionId, round), takeOver]);

  await expectRoundClean(accountId, results);
}

async function inRounds(run: (round: number) => Promise<void>): Promise<void> {
  for (let round = 0; round < ROUNDS; round++) await run(round);
}

function touchConcurrencyCases(): void {
  // CA «Session used during a password reset»
  it('20 rondas de touchSession a la vez que `consume`: sin errores y sin sesiones', async () => {
    await inRounds(touchDuringReset);
  });

  // CA «Session used during a password reset»
  it('20 rondas de touchSession a la vez que `takeOverForGoogle`: sin errores ni sesiones', async () => {
    await inRounds(touchDuringGoogle);
  });
}

describe('usar la sesión y cambiar la contraseña a la vez', touchConcurrencyCases);

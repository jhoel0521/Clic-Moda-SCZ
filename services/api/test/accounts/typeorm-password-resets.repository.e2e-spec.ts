import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../src/accounts/domain/customer-accounts.repository.port.js';
import {
  PASSWORD_RESETS_REPOSITORY,
  type PasswordResetsRepository,
} from '../../src/accounts/domain/password-resets.repository.port.js';
import { AccountEmail } from '../../src/accounts/domain/value-objects/account-email.vo.js';
import {
  hashOf,
  issueFor,
  NOW,
  passwordResetsContract,
  type ResetsHarness,
} from '../../src/accounts/testing/password-resets.contract.js';
import { countRows, insertSession, truncateAccounts } from './accounts-sql.js';

let moduleRef: TestingModule;
let db: DataSource;
let repo: PasswordResetsRepository;

beforeAll(async () => {
  moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  db = moduleRef.get(DataSource);
  repo = moduleRef.get<PasswordResetsRepository>(PASSWORD_RESETS_REPOSITORY, { strict: false });
});

afterAll(async () => {
  await moduleRef.close();
});

async function accountColumn(id: string, column: string): Promise<string | null> {
  const rows: Record<string, string | null>[] = await db.query(
    `SELECT ${column} FROM customer_accounts WHERE id = $1`,
    [id]
  );
  return rows[0][column];
}

async function harness(): Promise<ResetsHarness> {
  await truncateAccounts(db);
  const accounts = moduleRef.get<CustomerAccountsRepository>(CUSTOMER_ACCOUNTS_REPOSITORY, {
    strict: false,
  });
  return {
    repo,
    seedAccount: async (options) => {
      const email = AccountEmail.of(`${randomUUID()}@correo.bo`);
      const account = await accounts.create({ email, passwordHash: 'hash-viejo', now: NOW });
      if (options?.withGoogle) await accounts.attachGoogle(account.id, `sub-${randomUUID()}`);
      return account.id;
    },
    seedSession: (id) => insertSession(db, id),
    passwordHashOf: (id) => accountColumn(id, 'password_hash'),
    googleSubjectOf: (id) => accountColumn(id, 'google_subject'),
    sessionCount: (id) => countRows(db, 'customer_sessions', 'user_id', id),
  };
}

// La MISMA suite del fake, contra Postgres.
passwordResetsContract('TypeORM + Postgres', harness);

// PR «Two uses at once»
async function twoUsesAtOnce(): Promise<void> {
  const h = await harness();
  const account = await h.seedAccount();
  await issueFor(repo, account, 1);
  const use = (password: string) =>
    repo.consume({ tokenHash: hashOf(1), passwordHash: password, now: NOW });

  const results = await Promise.all([use('hash-a'), use('hash-b')]);

  expect(results.filter((r) => r === account)).toHaveLength(1);
  expect(results.filter((r) => r === null)).toHaveLength(1);
  expect(await h.passwordHashOf(account)).toBe(results[0] === account ? 'hash-a' : 'hash-b');
}

// PR «What the table holds»
async function whatTheTableHolds(): Promise<void> {
  const h = await harness();
  const account = await h.seedAccount();
  await issueFor(repo, account, 7);

  const rows: Record<string, unknown>[] = await db.query(
    'SELECT * FROM customer_password_resets WHERE account_id = $1',
    [account]
  );

  expect(rows).toHaveLength(1);
  expect(rows[0].token_hash).toBe(hashOf(7));
  expect(rows[0].created_by).toBe('11111111-1111-4111-8111-111111111111');
  expect(Object.keys(rows[0]).filter((key) => key.includes('token'))).toEqual(['token_hash']);
}

describe('TypeOrmPasswordResetsRepository: solo Postgres', () => {
  it('dos consume simultáneos: uno devuelve la cuenta, el otro null', twoUsesAtOnce);
  it('la tabla guarda el hash y no el token', whatTheTableHolds);
});

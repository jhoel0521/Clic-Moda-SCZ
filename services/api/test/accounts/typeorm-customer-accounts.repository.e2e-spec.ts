import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../src/accounts/domain/customer-accounts.repository.port.js';
import {
  EmailTakenError,
  PhoneAlreadyValidatedError,
} from '../../src/accounts/domain/errors/account.errors.js';
import { AccountEmail } from '../../src/accounts/domain/value-objects/account-email.vo.js';
import { AccountPhone } from '../../src/accounts/domain/value-objects/account-phone.vo.js';
import { customerAccountsContract } from '../../src/accounts/testing/customer-accounts.contract.js';
import { accountsHarness, truncateAccounts } from './accounts-sql.js';

let moduleRef: TestingModule;
let db: DataSource;
let repo: CustomerAccountsRepository;

beforeAll(async () => {
  moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  db = moduleRef.get(DataSource);
  repo = moduleRef.get<CustomerAccountsRepository>(CUSTOMER_ACCOUNTS_REPOSITORY, {
    strict: false,
  });
});

afterAll(async () => {
  await moduleRef.close();
});

// La MISMA suite que corre contra el fake, ahora contra Postgres.
customerAccountsContract('TypeORM + Postgres', async () => {
  await truncateAccounts(db);
  return accountsHarness(db, repo);
});

const NOW = new Date('2026-12-01T10:00:00Z');
const signUp = (address: string) =>
  repo.create({ email: AccountEmail.of(address), passwordHash: 'h', now: NOW });

async function accountWithPhone(address: string) {
  const account = await signUp(address);
  const phone = AccountPhone.of('+59171234567');
  await repo.updateProfile(account.id, { phone }, NOW);
  return account;
}

describe('TypeOrmCustomerAccountsRepository: carreras', () => {
  beforeEach(async () => {
    await truncateAccounts(db);
  });

  // CA «Two sign-ups at once»
  it('dos create simultáneos: uno resuelve y el otro lanza EmailTakenError', async () => {
    const results = await Promise.allSettled([signUp('ana@correo.bo'), signUp('ana@correo.bo')]);

    const rejected = results.filter((r) => r.status === 'rejected');
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(EmailTakenError);
  });

  it('dos validatePhone simultáneos del mismo número: uno resuelve y el otro lanza', async () => {
    const one = await accountWithPhone('ana@correo.bo');
    const two = await accountWithPhone('luz@correo.bo');
    const by = randomUUID();

    const results = await Promise.allSettled(
      [one, two].map((account) => repo.validatePhone(account.id, { by, now: NOW }))
    );

    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(PhoneAlreadyValidatedError);
  });
});

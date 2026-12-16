import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../src/accounts/domain/customer-accounts.repository.port.js';
import {
  SAVED_CARTS_REPOSITORY,
  type SavedCartsRepository,
} from '../../src/accounts/domain/saved-carts.repository.port.js';
import { AccountEmail } from '../../src/accounts/domain/value-objects/account-email.vo.js';
import { savedCartsContract } from '../../src/accounts/testing/saved-carts.contract.js';
import { truncateAccounts } from './accounts-sql.js';

let moduleRef: TestingModule;

beforeAll(async () => {
  moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
});

afterAll(async () => {
  await moduleRef.close();
});

// La MISMA suite del fake, contra Postgres; siembra las cuentas con el repositorio de cuentas.
savedCartsContract('TypeORM + Postgres', async () => {
  await truncateAccounts(moduleRef.get(DataSource));
  const accounts = moduleRef.get<CustomerAccountsRepository>(CUSTOMER_ACCOUNTS_REPOSITORY, {
    strict: false,
  });
  return {
    repo: moduleRef.get<SavedCartsRepository>(SAVED_CARTS_REPOSITORY, { strict: false }),
    seedAccount: async () => {
      const email = AccountEmail.of(`${randomUUID()}@correo.bo`);
      return (await accounts.create({ email, passwordHash: 'h', now: new Date() })).id;
    },
  };
});

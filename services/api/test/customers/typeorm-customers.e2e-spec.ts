import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { FindCustomerUseCase } from '../../src/customers/application/use-cases/find-customer.use-case.js';
import { RegisterCustomerUseCase } from '../../src/customers/application/use-cases/register-customer.use-case.js';
import {
  CUSTOMERS_REPOSITORY,
  type CustomersRepository,
} from '../../src/customers/domain/customers.repository.port.js';
import {
  customersRepositoryContract,
  type CustomersHarness,
} from '../../src/customers/testing/customers-repository.contract.js';
import { truncateAll } from '../support/db.js';

async function harness(moduleRef: TestingModule): Promise<CustomersHarness> {
  const db = moduleRef.get(DataSource);
  await truncateAll(db);
  return {
    repo: moduleRef.get<CustomersRepository>(CUSTOMERS_REPOSITORY),
    readSeenAt: async (id) =>
      (await db.query('SELECT seen_at FROM customers WHERE id = $1', [id]))[0].seen_at,
    advance: async (ms) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    },
  };
}

describe('TypeOrmCustomersRepository (e2e)', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  // La MISMA suite que corre contra el fake, ahora contra Postgres: incluye los registros a la vez.
  customersRepositoryContract('TypeORM + Postgres', () => harness(moduleRef));

  it('los casos de uso arrancan cableados', () => {
    expect(moduleRef.get(RegisterCustomerUseCase, { strict: false })).toBeInstanceOf(
      RegisterCustomerUseCase
    );
    expect(moduleRef.get(FindCustomerUseCase, { strict: false })).toBeInstanceOf(
      FindCustomerUseCase
    );
  });
});

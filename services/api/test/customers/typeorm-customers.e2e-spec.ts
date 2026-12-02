import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { FindCustomerUseCase } from '../../src/customers/application/use-cases/find-customer.use-case.js';
import { RegisterCustomerUseCase } from '../../src/customers/application/use-cases/register-customer.use-case.js';
import {
  CUSTOMERS_REPOSITORY,
  type CustomersRepository,
} from '../../src/customers/domain/customers.repository.port.js';
import { customersRepositoryContract } from '../../src/customers/testing/customers-repository.contract.js';
import { truncateAll } from '../support/db.js';

describe('TypeOrmCustomersRepository (e2e)', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  // La MISMA suite que corre contra el fake, ahora contra Postgres: incluye los registros a la vez.
  customersRepositoryContract('TypeORM + Postgres', async () => {
    await truncateAll(moduleRef.get(DataSource));
    return moduleRef.get<CustomersRepository>(CUSTOMERS_REPOSITORY);
  });

  it('los casos de uso arrancan cableados', () => {
    expect(moduleRef.get(RegisterCustomerUseCase, { strict: false })).toBeInstanceOf(
      RegisterCustomerUseCase
    );
    expect(moduleRef.get(FindCustomerUseCase, { strict: false })).toBeInstanceOf(
      FindCustomerUseCase
    );
  });
});

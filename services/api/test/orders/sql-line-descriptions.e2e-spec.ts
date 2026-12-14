import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlLineDescriptions } from '../../src/orders/infrastructure/persistence/sql-line-descriptions.js';
import { lineDescriptionsContract } from '../../src/orders/testing/line-descriptions.contract.js';
import { truncateAll } from '../support/db.js';
import { insertDescribedVariant } from './orders-sql.js';

let moduleRef: TestingModule;

describe('SqlLineDescriptions (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  lineDescriptionsContract('SQL + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return {
      port: new SqlLineDescriptions(db),
      seed: (input) => insertDescribedVariant(db, input),
    };
  });
});

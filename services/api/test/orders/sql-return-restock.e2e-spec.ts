import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlReturnRestock } from '../../src/orders/infrastructure/persistence/sql-return-restock.js';
import { returnRestockContract } from '../../src/orders/testing/return-restock.contract.js';
import { truncateAll } from '../support/db.js';
import { insertReturnCommand } from './dispatch-sql.js';

let moduleRef: TestingModule;

describe('SqlReturnRestock (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  returnRestockContract('SQL + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return {
      port: new SqlReturnRestock(db),
      seed: (orderId, lineNo, status, refundNo) =>
        insertReturnCommand(db, { orderId, lineNo, status, refundNo }),
    };
  });
});

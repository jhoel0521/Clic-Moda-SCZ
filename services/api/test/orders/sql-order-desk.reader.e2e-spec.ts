import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlOrderDeskReader } from '../../src/orders/infrastructure/persistence/sql-order-desk.reader.js';
import { orderDeskRowCases } from '../../src/orders/testing/order-desk.reader.contract.js';
import { truncateAll } from '../support/db.js';
import { seedDeskOrder } from './orders-sql.js';

let moduleRef: TestingModule;

describe('SqlOrderDeskReader (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  describe('OrderDeskReader (SQL + Postgres)', () => {
    orderDeskRowCases(async () => {
      const db = moduleRef.get(DataSource);
      await truncateAll(db);
      return { reader: new SqlOrderDeskReader(db), seed: (input) => seedDeskOrder(db, input) };
    });
  });
});

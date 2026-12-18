import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlShelfLocations } from '../../src/orders/infrastructure/persistence/sql-shelf-locations.js';
import {
  shelfLocationsContract,
  type ShelfStock,
} from '../../src/orders/testing/shelf-locations.contract.js';
import { truncateAll } from '../support/db.js';
import { insertOrderVariant } from './orders-sql.js';

let moduleRef: TestingModule;

// La variante con su fila de stock (con o sin estante), o sin fila si `stock` es null.
async function seedVariant(db: DataSource, stock: ShelfStock): Promise<string> {
  const id = await insertOrderVariant(db);
  if (stock) {
    await db.query('INSERT INTO stock_levels (variant_id, location) VALUES ($1, $2)', [
      id,
      stock.location,
    ]);
  }
  return id;
}

describe('SqlShelfLocations (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  shelfLocationsContract('SQL + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return { port: new SqlShelfLocations(db), seed: (stock) => seedVariant(db, stock) };
  });
});

import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';
import { insertCustomer } from './orders-sql.js';

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

beforeEach(async () => {
  await truncateAll(db);
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

async function insertOrder(customerId: string, source: string): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
       idempotency_key, request_hash)
     VALUES ($1, $2, $3, 'RESERVING', 'PICKUP', 1, now(), $4, $5)`,
    [id, customerId, source, randomUUID(), 'a'.repeat(64)]
  );
  return id;
}

// OL «The database accepts the web origin»
describe('migración del origen WEB', () => {
  it('la base acepta WEB y rechaza otro origen', async () => {
    const customerId = await insertCustomer(db);

    await insertOrder(customerId, 'WEB');

    await expect(insertOrder(customerId, 'SHOP')).rejects.toThrow('CK_orders_source');
  });

  it('no se deshace con un pedido WEB y sí sin él', async () => {
    const customerId = await insertCustomer(db);
    const id = await insertOrder(customerId, 'WEB');

    await expect(db.undoLastMigration()).rejects.toThrow(/Hay \d+ pedidos WEB/);

    await db.query('DELETE FROM orders WHERE id = $1', [id]);
    await db.undoLastMigration();
    await expect(insertOrder(customerId, 'WEB')).rejects.toThrow('CK_orders_source');
    await db.runMigrations();
  });
});

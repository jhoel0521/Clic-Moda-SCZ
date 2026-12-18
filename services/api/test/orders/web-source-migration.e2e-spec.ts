import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';
import { insertCustomer, testLinkCode } from './orders-sql.js';

const WEB_SOURCE = 'AddWebOrderSource1795000000001';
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

// Con `withLinkCode` en falso siembra en la forma anterior, para cuando la columna ya está deshecha.
async function insertOrder(
  customerId: string,
  source: string,
  withLinkCode = true
): Promise<string> {
  const id = randomUUID();
  const columns = withLinkCode ? ', link_code' : '';
  const marks = withLinkCode ? ', $6' : '';
  const params = [id, customerId, source, randomUUID(), 'a'.repeat(64)];
  if (withLinkCode) params.push(testLinkCode());
  await db.query(
    `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
       idempotency_key, request_hash${columns})
     VALUES ($1, $2, $3, 'RESERVING', 'PICKUP', 1, now(), $4, $5${marks})`,
    params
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

    try {
      // Deshace las migraciones posteriores y falla en la suya, que es la única que mira los pedidos.
      await expect(undoUntil(db, WEB_SOURCE)).rejects.toThrow(/Hay \d+ pedidos WEB/);

      await db.query('DELETE FROM orders WHERE id = $1', [id]);
      await db.undoLastMigration();
      await expect(insertOrder(customerId, 'WEB', false)).rejects.toThrow('CK_orders_source');
    } finally {
      await restoreMigrations(db);
    }
  });
});

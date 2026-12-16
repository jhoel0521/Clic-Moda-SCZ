import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'AddRetention1795300000001';
const DAY_MS = 86_400_000;
const ago = (days: number): Date => new Date(Date.now() - days * DAY_MS);

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

// Una clienta (sin `seen_at`: la columna todavía no existe) con su alta en `createdAt`.
async function insertOldCustomer(phone: string, createdAt: Date): Promise<string> {
  const id = randomUUID();
  await db.query(
    'INSERT INTO customers (id, phone, created_at, updated_at) VALUES ($1, $2, $3, $3)',
    [id, phone, createdAt]
  );
  return id;
}

async function insertOldOrder(customerId: string, createdAt: Date): Promise<void> {
  await db.query(
    `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
       idempotency_key, request_hash, created_at, updated_at)
     VALUES ($1, $2, 'WEB', 'EXPIRED', 'PICKUP', 1, $3, $4, repeat('a', 64), $3, $3)`,
    [randomUUID(), customerId, createdAt, randomUUID()]
  );
}

async function insertOldAccount(): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO customer_accounts (id, email, created_at, updated_at)
     VALUES ($1, $2, $3, $3)`,
    [id, `vieja-${id}@pruebas.example.bo`, ago(730)]
  );
  return id;
}

async function seenAt(id: string): Promise<Date> {
  const rows: { seen_at: Date }[] = await db.query('SELECT seen_at FROM customers WHERE id = $1', [
    id,
  ]);
  return rows[0].seen_at;
}

async function seedBeforeMigration() {
  await undoUntil(db, MIGRATION);
  await truncateAll(db);
  const [withOrderAt, withoutOrdersAt] = [ago(40), ago(10)];
  const withOrder = await insertOldCustomer('+59170000101', ago(200));
  await insertOldOrder(withOrder, withOrderAt);
  const withoutOrders = await insertOldCustomer('+59170000102', withoutOrdersAt);
  const account = await insertOldAccount();
  return { withOrder, withOrderAt, withoutOrders, withoutOrdersAt, account };
}

function existingRowsCases(): void {
  // CR «Existing customers on deploy day» y DR «Existing accounts on deploy day»
  it('rellena seen_at con el pedido más nuevo o el alta, y la cuenta con la hora de la migración', async () => {
    const seeded = await seedBeforeMigration();

    await restoreMigrations(db);

    expect((await seenAt(seeded.withOrder)).getTime()).toBe(seeded.withOrderAt.getTime());
    expect((await seenAt(seeded.withoutOrders)).getTime()).toBe(seeded.withoutOrdersAt.getTime());
    const rows: { age: number }[] = await db.query(
      `SELECT extract(epoch FROM (now() - last_sign_in_at))::float AS age
       FROM customer_accounts WHERE id = $1`,
      [seeded.account]
    );
    expect(rows[0].age).toBeLessThan(60);
  });
}

function defaultsCases(): void {
  // DR «Older code still inserts»
  it('un INSERT que no nombra las columnas nuevas sigue funcionando', async () => {
    await insertOldCustomer('+59170000103', new Date());
    const accountId = await insertOldAccount();

    const customers: { seen_at: Date }[] = await db.query(
      `SELECT seen_at FROM customers WHERE phone = '+59170000103'`
    );
    expect(Math.abs(customers[0].seen_at.getTime() - Date.now())).toBeLessThan(60_000);
    const accounts: { last_sign_in_at: Date }[] = await db.query(
      'SELECT last_sign_in_at FROM customer_accounts WHERE id = $1',
      [accountId]
    );
    expect(Math.abs(accounts[0].last_sign_in_at.getTime() - Date.now())).toBeLessThan(60_000);
  });
}

function checkCases(): void {
  it('retention_runs rechaza un modo que no existe', async () => {
    const insert = db.query(
      `INSERT INTO retention_runs (id, started_at, finished_at, mode, trigger, never_paid_days,
         idle_account_days, orders_deleted, customers_deleted, accounts_deleted,
         orders_held_by_case, orders_held_by_stock)
       VALUES ($1, now(), now(), 'OTRO', 'CLI', 90, 365, 0, 0, 0, 0, 0)`,
      [randomUUID()]
    );

    await expect(insert).rejects.toThrow('CK_retention_runs_mode');
  });
}

async function tableExists(): Promise<boolean> {
  const rows: unknown[] = await db.query(
    `SELECT 1 FROM pg_tables WHERE tablename = 'retention_runs'`
  );
  return rows.length === 1;
}

function undoAndRedoCases(): void {
  it('deshace y vuelve a aplicar la migración', async () => {
    await undoUntil(db, MIGRATION);
    expect(await tableExists()).toBe(false);

    await restoreMigrations(db);
    expect(await tableExists()).toBe(true);
  });
}

describe('migración AddRetention', () => {
  existingRowsCases();
  defaultsCases();
  checkCases();
  undoAndRedoCases();
});

import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
  await truncateAll(db);
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

async function columnsOf(table: string): Promise<string[]> {
  const rows: { column_name: string }[] = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
    [table]
  );
  return rows.map((row) => row.column_name).sort();
}

const insertCustomer = (phone: string): Promise<unknown> =>
  db.query('INSERT INTO customers (id, phone) VALUES ($1, $2)', [randomUUID(), phone]);

describe('migración de customers', () => {
  it('columnas de customers', async () => {
    const expected = ['created_at', 'id', 'name', 'phone', 'updated_at'];
    expect(await columnsOf('customers')).toEqual(expected);
  });

  it('teléfono único', async () => {
    await insertCustomer('59170000001');
    await expect(insertCustomer('59170000001')).rejects.toThrow('UQ_customers_phone');
  });

  it('se deshace y se rehace', async () => {
    await undoUntil(db, 'CreateCustomers1794900000002');
    expect(await columnsOf('customers')).toEqual([]);

    await restoreMigrations(db);

    expect(await columnsOf('customers')).toHaveLength(5);
  });
});

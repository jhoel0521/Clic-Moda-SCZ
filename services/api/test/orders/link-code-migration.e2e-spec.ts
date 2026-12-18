import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';
import { insertCustomer, testLinkCode } from './orders-sql.js';

const MIGRATION = 'AddOrderLinkCode1795500000001';
const FORMAT = /^[0-9A-HJKMNP-TV-Z]{10}$/;
// Más que una tanda de la migración (500), para que recorra varias.
const BEFORE = 1100;

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

beforeEach(async () => {
  await restoreMigrations(db);
  await truncateAll(db);
});

async function linkCodes(): Promise<string[]> {
  const rows: { link_code: string }[] = await db.query('SELECT link_code FROM orders');
  return rows.map((row) => row.link_code);
}

// `count` pedidos sembrados con SQL en la forma ANTERIOR: la columna `link_code` todavía no existe.
async function seedBefore(customerId: string, count: number): Promise<void> {
  await db.query(
    `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
       idempotency_key, request_hash)
     SELECT gen_random_uuid(), $1, 'WEB', 'RESERVING', 'PICKUP', 1, now(),
       gen_random_uuid()::text, repeat('a', 64)
     FROM generate_series(1, $2::int)`,
    [customerId, count]
  );
}

async function insertOrder(code: string): Promise<void> {
  const [customer] = await db.query('SELECT id FROM customers LIMIT 1');
  await db.query(
    `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
       idempotency_key, request_hash, link_code)
     VALUES ($1, $2, 'WEB', 'RESERVING', 'PICKUP', 1, now(), $3, repeat('a', 64), $4)`,
    [randomUUID(), customer.id, randomUUID(), code]
  );
}

describe('LK Orders created before this change', () => {
  it('todos quedan con un código de enlace válido y distinto', async () => {
    await undoUntil(db, MIGRATION);
    await seedBefore(await insertCustomer(db), BEFORE);

    await restoreMigrations(db);
    const codes = await linkCodes();

    expect(codes).toHaveLength(BEFORE);
    expect(codes.every((code) => FORMAT.test(code))).toBe(true);
    expect(new Set(codes).size).toBe(BEFORE);
  });

  it('con la base sin pedidos también se aplica', async () => {
    await undoUntil(db, MIGRATION);
    await restoreMigrations(db);

    expect(await linkCodes()).toEqual([]);
  });
});

describe('restricciones del código de enlace', () => {
  beforeEach(async () => {
    await insertCustomer(db);
  });

  it('el formato: 10 caracteres del alfabeto', async () => {
    await expect(insertOrder('7K3M9QX2A')).rejects.toThrow('CK_orders_link_code');
    await expect(insertOrder('7K3M9QX2AU')).rejects.toThrow('CK_orders_link_code');
    await expect(insertOrder('7k3m9qx2ab')).rejects.toThrow('CK_orders_link_code');
  });

  it('es único', async () => {
    const code = testLinkCode();
    await insertOrder(code);

    await expect(insertOrder(code)).rejects.toThrow('UQ_orders_link_code');
  });

  it('es obligatorio', async () => {
    const [customer] = await db.query('SELECT id FROM customers LIMIT 1');
    const sql = `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt,
      status_since, idempotency_key, request_hash)
      VALUES ($1, $2, 'WEB', 'RESERVING', 'PICKUP', 1, now(), $3, repeat('a', 64))`;

    await expect(db.query(sql, [randomUUID(), customer.id, randomUUID()])).rejects.toThrow(
      'link_code'
    );
  });
});

describe('reversión de la migración del código de enlace', () => {
  it('se deshace sin la columna y se rehace', async () => {
    const columns = async (): Promise<string[]> => {
      const rows: { column_name: string }[] = await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'orders'`
      );
      return rows.map((row) => row.column_name);
    };
    await undoUntil(db, MIGRATION);
    const without = await columns();
    await restoreMigrations(db);

    expect(without).not.toContain('link_code');
    expect(await columns()).toContain('link_code');
  });
});

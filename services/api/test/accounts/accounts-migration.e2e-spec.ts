import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'CreateCustomerAccounts1795100000001';
const TABLES = [
  'customer_accounts',
  'customer_sessions',
  'customer_oidc_logins',
  'customer_password_resets',
  'customer_wishlist_items',
  'customer_carts',
];

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

async function existing(): Promise<string[]> {
  const rows: { tablename: string }[] = await db.query(
    'SELECT tablename FROM pg_tables WHERE tablename = ANY($1)',
    [TABLES]
  );
  return rows.map((row) => row.tablename).sort();
}

async function hasOrderAccountColumn(): Promise<boolean> {
  const rows: unknown[] = await db.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'account_id'`
  );
  return rows.length > 0;
}

function insertAccount(validatedAt: string, validatedBy: string | null, phone: string | null) {
  return db.query(
    `INSERT INTO customer_accounts (id, email, phone, phone_validated_at, phone_validated_by)
     VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), `${randomUUID()}@correo.bo`, phone, validatedAt, validatedBy]
  );
}

function undoAndRedoCases(): void {
  it('deshace y vuelve a crear las seis tablas y la columna de orders', async () => {
    expect(await existing()).toEqual([...TABLES].sort());

    await undoUntil(db, MIGRATION);
    expect(await existing()).toEqual([]);
    expect(await hasOrderAccountColumn()).toBe(false);

    await restoreMigrations(db);
    expect(await existing()).toEqual([...TABLES].sort());
    expect(await hasOrderAccountColumn()).toBe(true);
  });
}

function checkCases(): void {
  it('el CHECK rechaza una validación sin número', async () => {
    await expect(insertAccount('2026-12-01T10:00:00Z', randomUUID(), null)).rejects.toThrow(
      'CK_customer_accounts_phone_validation'
    );
  });

  it('el CHECK rechaza una fecha de validación sin autor', async () => {
    await expect(insertAccount('2026-12-01T10:00:00Z', null, '+59171234567')).rejects.toThrow(
      'CK_customer_accounts_phone_validation'
    );
  });
}

function uniquePhoneCases(): void {
  const validated = (phone: string) => insertAccount('2026-12-01T10:00:00Z', randomUUID(), phone);

  it('un número validado es único', async () => {
    await validated('+59171234567');

    await expect(validated('+59171234567')).rejects.toThrow('UQ_customer_accounts_validated_phone');
  });

  it('un número sin validar puede repetirse', async () => {
    await validated('+59171234567');

    await db.query(`INSERT INTO customer_accounts (id, email, phone) VALUES ($1, $2, $3)`, [
      randomUUID(),
      'otra@correo.bo',
      '+59171234567',
    ]);
  });
}

describe('migración de cuentas de clientas', () => {
  beforeEach(async () => {
    await restoreMigrations(db);
    await truncateAll(db);
  });

  undoAndRedoCases();
  checkCases();
  uniquePhoneCases();
});

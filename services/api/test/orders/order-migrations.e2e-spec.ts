import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';
import { testLinkCode } from './orders-sql.js';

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
    const expected = ['created_at', 'id', 'name', 'phone', 'seen_at', 'updated_at'];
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

    expect(await columnsOf('customers')).toHaveLength(6);
  });
});

const ORDER_COLUMNS = [
  ...['id', 'number', 'customer_id', 'source', 'status', 'delivery_mode', 'ref', 'recipient_name'],
  ...['attempt', 'status_since', 'payment_claimed_at', 'payment_claimed_by', 'paid_at'],
  ...['reject_reason', 'expire_reason', 'attention_reason', 'cart_code', 'created_by'],
  ...['idempotency_key', 'request_hash', 'created_at', 'updated_at', 'account_id'],
  ...['delivery_status', 'prepared_at', 'prepared_by', 'delivered_at', 'delivered_by'],
  ...['delivery_address', 'link_code'],
  ...['sent_at', 'sent_by', 'pickup_at', 'problem_at', 'problem_by', 'returned_at', 'returned_by'],
  ...['delivery_city', 'recipient_phone', 'tracking', 'warehouse_note', 'problem_note'],
  ...['return_note', 'problem_kind', 'return_reason', 'returned_lines'],
];
const LINE_COLUMNS = [
  ...['order_id', 'line_no', 'variant_id', 'units', 'price_cents', 'sku'],
  ...['reservation_id', 'reservation_status', 'reject_reason'],
];
const CART_COLUMNS = [
  'code',
  'lines',
  'ref',
  'expires_at',
  'consumed_at',
  'order_id',
  'created_at',
];

type Row = Record<string, unknown>;

async function insertOrder(overrides: Row = {}): Promise<void> {
  const [customer] = await db.query('SELECT id FROM customers LIMIT 1');
  const values: Row = {
    id: randomUUID(),
    customer_id: customer.id,
    source: 'STAFF',
    status: 'RESERVING',
    delivery_mode: 'PICKUP',
    attempt: 1,
    status_since: new Date(),
    idempotency_key: randomUUID(),
    request_hash: 'a'.repeat(64),
    link_code: testLinkCode(),
    ...overrides,
  };
  const names = Object.keys(values).map((column) => `"${column}"`);
  const marks = names.map((_, index) => `$${index + 1}`);
  const sql = `INSERT INTO orders (${names.join(', ')}) VALUES (${marks.join(', ')})`;
  await db.query(sql, Object.values(values));
}

async function seedCustomer(): Promise<void> {
  await truncateAll(db);
  await insertCustomer('59170000009');
}

describe('migración de orders, order_lines y carts', () => {
  beforeEach(seedCustomer);

  it('columnas', async () => {
    expect(await columnsOf('orders')).toEqual([...ORDER_COLUMNS].sort());
    expect(await columnsOf('order_lines')).toEqual([...LINE_COLUMNS].sort());
    expect(await columnsOf('carts')).toEqual([...CART_COLUMNS].sort());
  });

  it('CHECK', async () => {
    await expect(insertOrder({ status: 'X' })).rejects.toThrow('CK_orders_status');
    await expect(insertOrder({ ref: 'Live Nov!' })).rejects.toThrow('CK_orders_ref');
  });

  it('número creciente', async () => {
    await insertOrder();
    await insertOrder();
    const rows = await db.query('SELECT number::int AS n FROM orders ORDER BY created_at, number');
    expect(rows[1].n).toBeGreaterThan(rows[0].n);
  });
});

describe('índices de orders', () => {
  beforeEach(seedCustomer);

  it('clave de idempotencia única', async () => {
    await insertOrder({ idempotency_key: 'clave-1' });
    await expect(insertOrder({ idempotency_key: 'clave-1' })).rejects.toThrow(
      'UQ_orders_idempotency_key'
    );
  });

  it('índices de orders', async () => {
    const sql = `SELECT indexname FROM pg_indexes WHERE tablename = 'orders'`;
    const names = (await db.query(sql)).map((row: { indexname: string }) => row.indexname);
    expect(names).toContain('IDX_orders_customer_status');
    const others = names.filter((name: string) => !/^(PK|UQ)_/.test(name));
    expect(others.sort()).toEqual([
      ...['IDX_orders_account_created', 'IDX_orders_customer_status', 'IDX_orders_dispatch_open'],
    ]);
  });
});

describe('reversión de orders', () => {
  beforeEach(seedCustomer);

  it('se deshace y se rehace', async () => {
    await undoUntil(db, 'CreateOrders1794900000003');
    for (const table of ['orders', 'order_lines', 'carts']) {
      expect(await columnsOf(table)).toEqual([]);
    }

    await restoreMigrations(db);

    expect(await columnsOf('carts')).toHaveLength(CART_COLUMNS.length);
  });
});

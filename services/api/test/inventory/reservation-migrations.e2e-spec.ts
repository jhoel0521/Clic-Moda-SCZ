import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { truncateAll } from '../support/db.js';
import { insertVariant } from './inventory-sql.js';
import { newDataSource, restoreMigrations, undoUntil } from './legacy-migrations.js';

const MIGRATION = 'AddStockReservations1794900000001';
let db: DataSource;
let variant: string;

beforeAll(async () => {
  db = await newDataSource();
  await truncateAll(db);
});

beforeEach(async () => {
  await truncateAll(db);
  variant = (await insertVariant(db, { sku: `RES-${randomUUID()}`, productName: 'Reserva' })).value;
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

type Row = Record<string, unknown>;

async function insertRow(table: string, values: Row): Promise<void> {
  const columns = Object.keys(values);
  const marks = columns.map((_, index) => `$${index + 1}`).join(', ');
  const names = columns.map((column) => `"${column}"`).join(', ');
  await db.query(`INSERT INTO ${table} (${names}) VALUES (${marks})`, Object.values(values));
}

function insertCommand(overrides: Row = {}): Promise<void> {
  return insertRow('stock_commands', {
    id: randomUUID(),
    variant_id: variant,
    type: 'RECEIVE',
    quantity: 1,
    reason: 'Prueba',
    operator: 'u-1',
    request_hash: 'a'.repeat(64),
    type_code: 'RECEIVE',
    ...overrides,
  });
}

const reserve = (overrides: Row = {}): Row => ({
  type: 'RESERVE',
  type_code: null,
  reservation_id: randomUUID(),
  holder_ref: 'h-1',
  line_no: 1,
  ...overrides,
});

const sell = (overrides: Row = {}): Row => ({
  type: 'SELL',
  type_code: 'SALE',
  reservation_id: randomUUID(),
  ...overrides,
});

function insertReservation(overrides: Row = {}): Promise<void> {
  return insertRow('stock_reservations', {
    id: randomUUID(),
    variant_id: variant,
    holder_ref: 'h-1',
    line_no: 1,
    units: 1,
    status: 'ACTIVE',
    expires_at: new Date(Date.now() + 60_000),
    ...overrides,
  });
}

const commandPhoto = (): Promise<Row[]> =>
  db.query('SELECT id, type, type_code, quantity, status FROM stock_commands ORDER BY seq');

const rejects = (promise: Promise<unknown>, name: string) => expect(promise).rejects.toThrow(name);

async function insertOldCommand(): Promise<void> {
  await db.query(
    `INSERT INTO stock_commands (id, variant_id, type, type_code, quantity, reason, operator, request_hash, status, resolved_at)
     VALUES ($1, $2, 'RECEIVE', 'RECEIVE', 4, 'Antiguo', 'u-1', repeat('a', 64), 'APPLIED', now())`,
    [randomUUID(), variant]
  );
}

describe('migración de las reservas', () => {
  it('los comandos anteriores quedan iguales', async () => {
    await undoUntil(db, MIGRATION);
    await insertOldCommand();
    const before = await commandPhoto();

    await restoreMigrations(db);

    expect(before).toHaveLength(1);
    expect(await commandPhoto()).toEqual(before);
  });
});

describe('restricciones de stock_commands', () => {
  it('un comando de reserva sin reservation_id se rechaza', async () => {
    const name = 'CK_stock_commands_reservation';
    await rejects(insertCommand(reserve({ reservation_id: null })), name);
    await rejects(insertCommand(sell({ reservation_id: null })), name);
  });

  it('SR Reservation command without holder or line: se rechaza en la base', async () => {
    const name = 'CK_stock_commands_holder';
    await rejects(insertCommand(reserve({ holder_ref: null })), name);
    await rejects(insertCommand(reserve({ line_no: null })), name);
    await rejects(insertCommand(sell({ holder_ref: 'h-1', line_no: 1 })), name);
    const rows = await db.query(`SELECT 1 FROM stock_commands WHERE type IN ('RESERVE','SELL')`);
    expect(rows).toHaveLength(0);
  });

  it('SR Reservation command without holder or line: RELEASE y EXPIRE', async () => {
    const name = 'CK_stock_commands_holder';
    const release = { type: 'RELEASE', type_code: null, reservation_id: randomUUID() };
    const expire = { type: 'EXPIRE', type_code: null, reservation_id: randomUUID() };
    await rejects(insertCommand({ ...release, holder_ref: 'h-1' }), name);
    await rejects(insertCommand({ ...expire, line_no: 1 }), name);
    await insertCommand(release);
  });
});

describe('type_code de stock_commands', () => {
  it('type_code nulo solo en RESERVE, RELEASE y EXPIRE', async () => {
    const name = 'CK_stock_commands_type_code';
    await rejects(insertCommand({ type_code: null }), name);
    await rejects(insertCommand(reserve({ type_code: 'SALE' })), name);
    await insertCommand(sell());
  });
});

describe('stock_reservations', () => {
  it('rechaza motivos incoherentes y aplica los valores por defecto', async () => {
    const name = 'CK_stock_reservations_rejected';
    await rejects(insertReservation({ status: 'REJECTED', expires_at: null }), name);
    await rejects(insertReservation({ reject_reason: 'PROCESSING_FAILED' }), name);
    await insertReservation();
    const [row] = await db.query('SELECT sale_failed, expire_attempts FROM stock_reservations');
    expect(row).toEqual({ sale_failed: false, expire_attempts: 0 });
  });

  it('acota los intentos de vencimiento', async () => {
    const name = 'CK_stock_reservations_expire_attempts';
    await rejects(insertReservation({ expire_attempts: 1_000_000 }), name);
    await rejects(insertReservation({ expire_attempts: -1 }), name);
  });

  it('exige fecha y titular, y admite la liberada vacía', async () => {
    await rejects(insertReservation({ expires_at: null }), 'CK_stock_reservations_active');
    await rejects(insertReservation({ holder_ref: null }), 'CK_stock_reservations_holder');
    const empty = { status: 'RELEASED', units: 0, holder_ref: null, line_no: null };
    await insertReservation({ ...empty, expires_at: null });
  });

  it('una sola reserva viva por titular y línea', async () => {
    await insertReservation();
    await rejects(insertReservation(), 'UQ_stock_reservations_line');
  });
});

describe('deshacer la migración', () => {
  it('el down se niega con un comando de reserva y restaura sin ellos', async () => {
    await insertCommand(reserve());

    await expect(undoUntil(db, MIGRATION)).rejects.toThrow(/1 comandos de reserva/);

    await db.query('TRUNCATE stock_commands CASCADE');
    await undoUntil(db, MIGRATION);
    const sql = `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'stock_commands' AND column_name = 'type_code'`;
    expect(await db.query(sql)).toEqual([{ is_nullable: 'NO' }]);
  });
});

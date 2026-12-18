import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'ExtendCustomerSessions1795600000002';
const INDEX = 'IDX_customer_sessions_last_active';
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

// Una sesión abierta hace `openedDaysAgo` días que vence a los `termDays` de abrirse (30 es la forma
// anterior).
async function insertSession(openedDaysAgo: number, termDays = 30): Promise<string> {
  const id = randomUUID();
  const createdAt = ago(openedDaysAgo);
  await db.query(
    `INSERT INTO customer_sessions (id, user_id, created_at, expires_at, last_active_at)
     VALUES ($1, $2, $3, $4, $3)`,
    [id, randomUUID(), createdAt, new Date(createdAt.getTime() + termDays * DAY_MS)]
  );
  return id;
}

// Cuántos días hay entre que se abrió la sesión y su vencimiento.
async function termOf(id: string): Promise<number> {
  const rows: { days: number }[] = await db.query(
    `SELECT round(extract(epoch FROM (expires_at - created_at)) / 86400)::int AS days
     FROM customer_sessions WHERE id = $1`,
    [id]
  );
  return rows[0].days;
}

async function hasIndex(): Promise<boolean> {
  const rows: unknown[] = await db.query('SELECT 1 FROM pg_indexes WHERE indexname = $1', [INDEX]);
  return rows.length > 0;
}

function deployDayCases(): void {
  // CA «Sessions open on deploy day»
  it('una sesión abierta hace 29 días, sin vencer, pasa a vencer a los 36.500 días', async () => {
    await undoUntil(db, MIGRATION);
    const open = await insertSession(29);

    await restoreMigrations(db);

    expect(await termOf(open)).toBe(36_500);
  });

  // CA «Sessions already expired on deploy day»
  it('una sesión abierta hace 40 días sigue vencida y no vuelve a servir', async () => {
    await undoUntil(db, MIGRATION);
    const expired = await insertSession(40);

    await restoreMigrations(db);

    expect(await termOf(expired)).toBe(30);
    const rows: unknown[] = await db.query(
      'SELECT 1 FROM customer_sessions WHERE id = $1 AND expires_at > now()',
      [expired]
    );
    expect(rows).toHaveLength(0);
  });
}

function undoCases(): void {
  it('baja con undoUntil, devuelve las sesiones a 30 días y quita el índice; vuelve a subir', async () => {
    expect(await hasIndex()).toBe(true);
    const open = await insertSession(5, 36_500);

    await undoUntil(db, MIGRATION);
    expect(await hasIndex()).toBe(false);
    expect(await termOf(open)).toBe(30);

    await restoreMigrations(db);
    expect(await hasIndex()).toBe(true);
  });

  it('bajar no falla con una sesión de más de 30 días: solo queda vencida', async () => {
    const old = await insertSession(60, 36_500);

    await undoUntil(db, MIGRATION);

    expect(await termOf(old)).toBe(30);
  });
}

describe('migración de las sesiones de clientas sin tope fijo', () => {
  beforeEach(async () => {
    await restoreMigrations(db);
    await truncateAll(db);
  });

  deployDayCases();
  undoCases();
});

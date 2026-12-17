import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'CreateStaffSessions1795600000001';
const OLD_TABLES = ['refresh_tokens', 'revoked_refresh_families'];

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

async function tablesNamed(names: string[]): Promise<string[]> {
  const rows: { tablename: string }[] = await db.query(
    'SELECT tablename FROM pg_tables WHERE tablename = ANY($1)',
    [names]
  );
  return rows.map((row) => row.tablename).sort();
}

async function insertUser(): Promise<string> {
  const id = randomUUID();
  await db.query(`INSERT INTO users (id, email, name) VALUES ($1, $2, 'Ana')`, [
    id,
    `${id}@correo.bo`,
  ]);
  return id;
}

function insertSession(userId: string): Promise<unknown> {
  return db.query(
    `INSERT INTO staff_sessions (id, key_hash, user_id, created_at, last_used_at)
     VALUES ($1, 'hash', $2, now(), now())`,
    [randomUUID().replaceAll('-', '').slice(0, 16), userId]
  );
}

describe('migración de las sesiones del personal', () => {
  it('sube con la tabla nueva y sin las dos de renovación', async () => {
    expect(await tablesNamed(['staff_sessions'])).toEqual(['staff_sessions']);
    expect(await tablesNamed(OLD_TABLES)).toEqual([]);
  });

  it('baja con undoUntil, devuelve las dos tablas vacías y vuelve a subir', async () => {
    await undoUntil(db, MIGRATION);
    const down = [await tablesNamed(['staff_sessions']), await tablesNamed(OLD_TABLES)];
    const [{ n }] = await db.query('SELECT count(*)::int AS n FROM refresh_tokens');
    await restoreMigrations(db);

    expect(down).toEqual([[], [...OLD_TABLES].sort()]);
    expect(n).toBe(0);
    expect(await tablesNamed(['staff_sessions'])).toEqual(['staff_sessions']);
    expect(await tablesNamed(OLD_TABLES)).toEqual([]);
  });

  it('borrar a la persona borra sus sesiones y no las de otra', async () => {
    const [ana, beto] = [await insertUser(), await insertUser()];
    await insertSession(ana);
    await insertSession(beto);

    await db.query('DELETE FROM users WHERE id = $1', [ana]);
    const rows: { user_id: string }[] = await db.query('SELECT user_id FROM staff_sessions');

    expect(rows.map((row) => row.user_id)).toEqual([beto]);
  });
});

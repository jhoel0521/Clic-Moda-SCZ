import type { DataSource } from 'typeorm';
import { SEED_TYPES } from '../../src/inventory/domain/movement-type-seed.js';

export async function assertTestDatabase(dataSource: DataSource): Promise<void> {
  const [row] = await dataSource.query('select current_database() as db');
  if (!String(row.db).endsWith('_test')) {
    throw new Error(`Se niega a limpiar "${row.db}": no es una base de pruebas (_test).`);
  }
}

const isDeadlock = (error: unknown): boolean =>
  (error as { code?: string } | null)?.code === '40P01' ||
  String(error).includes('deadlock detected');

// Repite `run` si Postgres la aborta por un interbloqueo (un trabajador encendido compite con el
// vaciado); hasta `attempts` ejecuciones. Otro error y el último interbloqueo se relanzan tal cual.
export async function retryOnDeadlock<T>(run: () => Promise<T>, attempts = 5): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= attempts || !isDeadlock(error)) throw error;
    }
  }
}

// Vacía todas las tablas de aplicación entre casos (excepto el historial de migraciones).
export async function truncateAll(dataSource: DataSource): Promise<void> {
  await assertTestDatabase(dataSource);
  const rows: { tablename: string }[] = await dataSource.query(
    "select tablename from pg_tables where schemaname = 'public' and tablename <> 'migrations'"
  );
  if (!rows.length) return;
  const tables = rows.map((row) => `"${row.tablename}"`).join(', ');
  await retryOnDeadlock(() => dataSource.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`));
  await reseedMovementTypes(dataSource);
  if (rows.some((row) => row.tablename === 'channel_settings')) {
    await reseedChannelSettings(dataSource);
  }
}

// La fila única del interruptor del agente la deja la migración del canal de chat: tras vaciar todo se
// vuelve a insertar con el agente encendido, como en una base recién migrada.
export async function reseedChannelSettings(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    'INSERT INTO channel_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING'
  );
}

// Los tipos con los que nace el sistema son datos de referencia (los deja la migración): tras vaciar
// todo se vuelven a insertar, para que cada caso parta del mismo estado que una base recién migrada.
export async function reseedMovementTypes(dataSource: DataSource): Promise<void> {
  for (const [index, seed] of SEED_TYPES.entries()) {
    await dataSource.query(
      `INSERT INTO movement_types (code, name, kind, system, created_at)
       VALUES ($1, $2, $3, $4, now() + ($5 * interval '1 millisecond'))`,
      [seed.code, seed.name, seed.kind, seed.system, index]
    );
  }
}

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DB = 'clic_moda_flows';
const API_ENV = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'services', 'api', '.env');

// El usuario de Postgres sale de `services/api/.env`, igual que en `start-api.mjs`.
const dbUser = (): string => /^DB_USER=(.+)$/m.exec(readFileSync(API_ENV, 'utf8'))?.[1]?.trim() ?? 'postgres';

// Corre una sentencia SQL en la base de flujos con el mismo `psql` de Docker que usa `start-api.mjs` y devuelve
// las filas como texto (columnas separadas por «|»). Solo para preparar datos que la API no deja cambiar.
export function sql(statement: string): string[][] {
  const user = dbUser();
  const args = ['exec', 'clic-moda-postgres', 'psql', '-U', user, '-d', DB, '-tA', '-c', statement];
  const result = spawnSync('docker', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`SQL falló: ${result.stderr}`);
  return result.stdout
    .split('\n')
    .filter((line) => line.trim() !== '' && !/^(UPDATE|INSERT|DELETE) /.test(line))
    .map((line) => line.split('|'));
}

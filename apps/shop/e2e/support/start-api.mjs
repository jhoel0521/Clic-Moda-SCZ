// Arranca la API para las pruebas de navegador de la tienda con su PROPIA base (clic_moda_shop_e2e) dentro del
// Postgres de Docker del proyecto: nunca toca los datos de desarrollo. Lo ejecuta Playwright como webServer.
//   Requiere: pnpm docker:up  (Postgres arriba)  y services/api/.env
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const api = join(root, 'services', 'api');
process.loadEnvFile(join(api, '.env'));

export const DB = 'clic_moda_shop_e2e';
const PASSWORD = 'ShopE2ePassword1';
const MANAGER = 'gerente@shop-e2e.local';
// Las imágenes van a disco (no a SeaweedFS). Comparte carpeta con las pruebas del panel: nunca corren a la vez.
const env = {
  ...process.env,
  DB_NAME: DB,
  DB_HOST: 'localhost',
  PORT: '10016',
  INITIAL_MANAGER_PASSWORD: PASSWORD,
  MEDIA_STORAGE: 'disk',
  MEDIA_DISK_DIR: '.media-flows',
};

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: api,
    env,
    stdio: 'inherit',
    shell: command === 'pnpm' && process.platform === 'win32', // solo pnpm necesita shell en Windows
    ...options,
  });
  if (result.status !== 0) throw new Error(`Falló: ${command} ${args.join(' ')}`);
}

// psql dentro del contenedor del Postgres del proyecto.
const psql = (database, sql) => [
  'exec',
  'clic-moda-postgres',
  'psql',
  '-U',
  process.env.DB_USER,
  '-d',
  database,
  '-tA',
  '-c',
  sql,
];

function databaseExists() {
  const query = `SELECT 1 FROM pg_database WHERE datname='${DB}'`;
  const exists = spawnSync('docker', psql('postgres', query), { encoding: 'utf8' });
  if (exists.status !== 0)
    throw new Error(
      'Docker no responde: ejecuta "pnpm docker:up" antes de las pruebas de navegador.'
    );
  return Boolean(exists.stdout.trim());
}

function ensureDatabase() {
  // La base se recrea LIMPIA en cada corrida: así los conteos de las pruebas (30, 50, 100 modelos) no dependen
  // de lo que dejó la corrida anterior.
  if (databaseExists()) run('docker', psql('postgres', `DROP DATABASE ${DB} WITH (FORCE)`));
  run('docker', psql('postgres', `CREATE DATABASE ${DB}`));
  rmSync(join(api, '.media-flows'), { recursive: true, force: true });
}

ensureDatabase();
run('pnpm', ['build']);
run('node', [
  'node_modules/typeorm/cli.js',
  'migration:run',
  '-d',
  'dist/shared/infrastructure/database/data-source.js',
]);
run('node', ['dist/identity/infrastructure/cli/seed-manager.js'], {
  env: { ...env, INITIAL_MANAGER_EMAIL: MANAGER },
});
const server = spawn('node', ['dist/main.js'], { cwd: api, env, stdio: 'inherit' });
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill());

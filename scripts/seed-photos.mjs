// Fotos de desarrollo: sube las imágenes de una carpeta a los productos, por la API (como el panel).
//
//   pnpm db:seed:photos -- <carpeta> [--dry] [--force]
//
// Con PANEL_URL (p. ej. https://panel.ejemplo.com) entra y sube por el panel, sin abrir la API a internet
// (la demo en Coolify, docs/operacion.md).
//
// Los archivos se llaman <slug>-<n>.jpg|png|webp (bota-andes-1.jpg, bota-andes-2.jpg…). La foto 1 es la
// principal. Por omisión no toca productos que ya tienen fotos (--force las reemplaza); --dry solo muestra
// el plan. Hace falta el Gerente: PHOTOS_EMAIL y PHOTOS_PASSWORD (la contraseña no se guarda en el repo).
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadPorts } from './ports.mjs';
import { applyPlan, groupBySlug, listProducts, login, loginPanel, logout, plan } from './lib/seed-photos.mjs';

const fail = (message) => (console.error(`✖ ${message}`), process.exit(1));

function options(argv) {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')));
  const folder = argv.find((arg) => !arg.startsWith('--'));
  if (!folder) fail('Falta la carpeta: pnpm db:seed:photos -- <carpeta> [--dry] [--force]');
  return { folder: resolve(folder), dry: flags.has('--dry'), force: flags.has('--force') };
}

function credentials() {
  const { PHOTOS_EMAIL: email, PHOTOS_PASSWORD: password } = process.env;
  if (!email || !password) fail('Define PHOTOS_EMAIL y PHOTOS_PASSWORD (el Gerente de desarrollo).');
  return { email, password };
}

// La sesión: por el panel (PANEL_URL) o directo contra la API.
async function session() {
  const fetcher = fetch;
  if (process.env.PANEL_URL) return { fetcher, ...(await loginPanel({ panel: process.env.PANEL_URL, fetcher, ...credentials() })) };
  const api = process.env.API_URL ?? `http://localhost:${loadPorts().apps?.api ?? 10010}`;
  return { api, fetcher, token: await login({ api, fetcher, ...credentials() }) };
}

function show(items) {
  for (const { slug, files, skip } of items) {
    console.log(`${skip ? '–' : '✔'} ${slug}: ${files.length} foto(s)${skip ? ` — se omite: ${skip}` : ''}`);
  }
}

// Sale al terminar, bien o mal. Si salir falla solo avisa: no cambia el resultado de la carga ni tapa su error.
async function signOut(ctx) {
  try {
    await logout(ctx);
  } catch (error) {
    console.warn(`⚠ No se pudo cerrar la sesión: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function upload(ctx, { folder, dry, force }) {
  const items = plan(groupBySlug(readdirSync(folder)), await listProducts(ctx), { force });
  show(items);
  if (dry) return console.log('Prueba (--dry): no se subió nada.');
  for (const item of items.filter((entry) => entry.product)) {
    const count = await applyPlan(ctx, item, (name) => readFileSync(resolve(folder, name)));
    console.log(`↑ ${item.slug}: ${count} foto(s) subidas y asignadas`);
  }
}

// `fail` termina el proceso: solo se llama antes de entrar o desde el catch final, cuando `finally` ya salió.
async function main() {
  const opts = options(process.argv.slice(2));
  if (groupBySlug(readdirSync(opts.folder)).size === 0) fail(`No hay archivos con el formato <slug>-<n>.jpg en ${opts.folder}`);
  const ctx = await session();
  try {
    await upload(ctx, opts);
  } finally {
    await signOut(ctx);
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));

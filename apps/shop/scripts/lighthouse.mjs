// Medición de rendimiento con Lighthouse (shop-storefront-v2, D1).
//
// Condiciones fijas, para que la línea base y la puerta se midan igual:
//   - La tienda CONSTRUIDA (`pnpm --dir apps/shop build` y `node apps/shop/dist/server/entry.mjs`), nunca `dev`.
//   - La API y la base de desarrollo con `db:seed:catalog` y `db:seed:photos` (9 productos con fotos).
//   - Google Chrome de la máquina (lo encuentra `chrome-launcher`; `CHROME_PATH` lo fija si hace falta),
//     sin extensiones, con el perfil limpio que crea `chrome-launcher`, y la misma máquina en cada medición.
//   - El preajuste móvil de Lighthouse (el de por omisión) y 3 corridas por URL; se informa la MEDIANA de
//     cada métrica por separado, no la de una corrida entera.
//
// `LIGHTHOUSE_CHROME_FLAGS` agrega opciones de Chrome (p. ej. `--ignore-certificate-errors` con los certificados locales de Caddy).
//
// Uso (sin `--` después del script de pnpm):
//   pnpm --dir apps/shop lighthouse --base http://localhost:10012 --nombre base /catalogo /p/stiletto-luna /
//   pnpm --dir apps/shop lighthouse --base http://localhost:10012 --nombre puerta --puerta /catalogo /p/stiletto-luna /
//
// `--puerta` hace que el script termine con error si /catalogo o /p/stiletto-luna no cumplen el presupuesto.
// Las demás rutas (la portada) se miden y se anotan, pero no deciden.
// Escribe el resumen en `apps/shop/lighthouse/<AAAA-MM-DD>-<nombre>.json`, junto a este script, sin importar
// desde qué carpeta se lo llame (así sirve desde un worktree aparte apuntando a otra tienda con `--base`).
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RUNS = 3;
export const DEFAULT_BASE = 'http://localhost:10012';
export const DEFAULT_PATHS = ['/catalogo', '/p/stiletto-luna', '/'];
// Las páginas que deciden la puerta; las demás solo se anotan.
export const GATE_PATHS = ['/catalogo', '/p/stiletto-luna'];
// Presupuesto: rendimiento, accesibilidad y SEO mínimos; LCP (segundos) y CLS máximos.
export const BUDGET = { performance: 90, accessibility: 95, seo: 95, lcp: 2.5, cls: 0.1 };
const METRICS = ['performance', 'accessibility', 'seo', 'lcp', 'cls'];
const OUT_DIR = fileURLToPath(new URL('../lighthouse/', import.meta.url));

// Opciones de Chrome: sin pantalla y las que pida LIGHTHOUSE_CHROME_FLAGS.
const chromeFlags = () => [
  '--headless=new',
  ...(process.env.LIGHTHOUSE_CHROME_FLAGS?.split(' ').filter(Boolean) ?? []),
];

// Mediana de una lista de números (la del medio; con cantidad par, el promedio de los dos del medio).
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Resume las corridas de una URL: la mediana de CADA métrica por separado.
export function summarize(runs) {
  return Object.fromEntries(
    METRICS.map((metric) => [metric, median(runs.map((run) => run[metric]))])
  );
}

// Lista de incumplimientos de una página contra el presupuesto. Solo las páginas de la puerta deciden.
export function checkBudget(path, summary) {
  if (!GATE_PATHS.includes(path)) return [];
  const failures = [];
  for (const metric of ['performance', 'accessibility', 'seo']) {
    if (summary[metric] < BUDGET[metric])
      failures.push(`${path}: ${metric} ${summary[metric]} < ${BUDGET[metric]}`);
  }
  if (summary.lcp > BUDGET.lcp) failures.push(`${path}: lcp ${summary.lcp} s > ${BUDGET.lcp} s`);
  if (summary.cls > BUDGET.cls) failures.push(`${path}: cls ${summary.cls} > ${BUDGET.cls}`);
  return failures;
}

// Opciones de la línea de órdenes: --base, --nombre, --puerta y las rutas.
export function parseArgs(argv) {
  const options = { base: DEFAULT_BASE, nombre: 'medicion', puerta: false, paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--puerta') options.puerta = true;
    else if (arg === '--base' || arg === '--nombre') options[arg.slice(2)] = argv[++i];
    else if (arg.startsWith('--')) throw new Error(`Opción desconocida: ${arg}`);
    else options.paths.push(arg);
  }
  if (!options.base || !options.nombre) throw new Error('Falta el valor de --base o --nombre');
  if (options.paths.length === 0) options.paths = DEFAULT_PATHS;
  return options;
}

// Fecha local AAAA-MM-DD (no UTC: a la noche en Bolivia `toISOString` ya daría el día siguiente).
export function localDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const round = (value, digits) => Number(value.toFixed(digits));

// Una corrida de Lighthouse (perfil móvil por omisión) con el Chrome de la máquina.
export async function runOnce(url) {
  const { default: lighthouse } = await import('lighthouse');
  const chromeLauncher = await import('chrome-launcher');
  const chrome = await chromeLauncher.launch({ chromeFlags: chromeFlags() });
  try {
    const flags = { port: chrome.port, output: 'json', logLevel: 'error' };
    const { lhr } = await lighthouse(url, {
      ...flags,
      onlyCategories: ['performance', 'accessibility', 'seo'],
    });
    return {
      performance: Math.round(lhr.categories.performance.score * 100),
      accessibility: Math.round(lhr.categories.accessibility.score * 100),
      seo: Math.round(lhr.categories.seo.score * 100),
      lcp: round(lhr.audits['largest-contentful-paint'].numericValue / 1000, 2),
      cls: round(lhr.audits['cumulative-layout-shift'].numericValue, 3),
      // 1 = la página se puede guardar al salir; 0 = algo lo impide; null = no se evaluó.
      bfcache: lhr.audits['bf-cache']?.score ?? null,
    };
  } finally {
    chrome.kill();
  }
}

async function measure(base, path) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await runOnce(new URL(path, base).href));
  return { ...summarize(runs), bfcache: runs.every((run) => run.bfcache !== 0), runs };
}

function printSummary(path, summary) {
  const { performance, accessibility, seo, lcp, cls, bfcache } = summary;
  console.log(
    `${path}  rend ${performance}  acces ${accessibility}  seo ${seo}  LCP ${lcp} s  CLS ${cls}  bfcache ${bfcache ? 'ok' : 'BLOQUEADA'}`
  );
}

function save(options, pages, failures) {
  mkdirSync(OUT_DIR, { recursive: true });
  const file = new URL(`${localDate()}-${options.nombre}.json`, pathToFileURL(OUT_DIR));
  const report = {
    fecha: localDate(),
    base: options.base,
    puerta: options.puerta,
    pages,
    failures,
  };
  writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Resumen escrito en ${fileURLToPath(file)}`);
}

export async function main(argv) {
  const options = parseArgs(argv);
  const pages = {};
  const failures = [];
  for (const path of options.paths) {
    pages[path] = await measure(options.base, path);
    printSummary(path, pages[path]);
    failures.push(...checkBudget(path, pages[path]));
  }
  save(options, pages, failures);
  if (options.puerta && failures.length > 0) {
    console.error(`No cumple el presupuesto:\n${failures.join('\n')}`);
    process.exitCode = 1;
  }
}

// Solo corre al ejecutarlo; las pruebas importan las funciones puras sin cargar Lighthouse.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

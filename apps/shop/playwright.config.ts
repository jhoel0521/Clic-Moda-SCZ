import { defineConfig, devices } from '@playwright/test';

// Pruebas de navegador de la tienda contra la API REAL (base propia clic_moda_shop_e2e en el Postgres de Docker
// del proyecto). Puertos privados 10016 (API) y 10017 (tienda) para no chocar con `pnpm dev` ni con el panel.
// Se ejecutan con: pnpm --dir apps/shop test:e2e
// Requisitos: pnpm docker:up y el navegador de Playwright (pnpm --dir apps/shop exec playwright install chromium).
// Nunca corren a la vez que las del panel ni las de la API: usan el mismo Postgres.
const API = 'http://localhost:10016';
const SHOP = 'http://localhost:10017';
const MOBILE =
  /smoke|password-toggle|filters-checkbox|catalog-masonry|catalog-more|home-bento|text-zoom|controls|live-order|long-session/;
const DESKTOP = /smoke|password-toggle|filters-checkbox|catalog-masonry|home-bento|text-zoom/;

export default defineConfig({
  testDir: './e2e',
  workers: 1, // comparten base de datos: se ejecutan de uno en uno
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: SHOP, trace: 'retain-on-failure' },
  webServer: [
    { command: 'node e2e/support/start-api.mjs', url: `${API}/health`, timeout: 240_000 },
    {
      command: 'pnpm build && node dist/server/entry.mjs',
      url: SHOP,
      timeout: 240_000,
      env: { HOST: '127.0.0.1', PORT: '10017', API_URL: API },
    },
  ],
  projects: [
    {
      name: 'movil-360',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 360, height: 740 },
        // El navegador de prueba nunca usa la caché de ida y vuelta (BackForwardCacheDisabledForDelegate), así que
        // «volver desde un producto» se prueba por el respaldo: las tarjetas y la posición se reponen desde el historial.
        // Que la página sí entre en esa caché lo mide Lighthouse (`bf-cache`), no estas pruebas.
      },
      testMatch: MOBILE,
    },
    {
      name: 'escritorio',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
      testMatch: DESKTOP,
    },
  ],
});

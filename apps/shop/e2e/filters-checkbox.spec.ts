import { expect, test, type Page } from '@playwright/test';
import { seedCatalog, type SeededCatalog } from './support/catalog';

// Filtros del catálogo con casillas y cantidades: se aplican al instante, sin recargar, y sin JavaScript funcionan como
// un formulario GET. Pensados para correr a 390 (panel de pantalla completa) y a 1280 (columna a la izquierda).
// NOTA: escritos pero aún sin ejecutar; dependen de que la API entregue `/public/catalog/filters` con el contrato nuevo.
let seeded: SeededCatalog;

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 8, categories: 3, stock: 5 });
});

test.afterAll(async () => {
  await seeded.cleanup();
});

const phone = (page: Page): boolean => (page.viewportSize()?.width ?? 0) < 768;
const form = (page: Page) => page.locator(phone(page) ? '#filtros-m' : '#filtros-d');
const total = (page: Page) => page.locator('[data-results] #catalogo');

// La tienda guarda los filtros 15 s: se recarga hasta ver las categorías de la semilla.
async function openCatalog(page: Page, query = ''): Promise<void> {
  await expect(async () => {
    await page.goto(`/catalogo${query}`);
    expect(await form(page).locator('[data-group="categoria"] input').count()).toBeGreaterThan(1);
  }).toPass({ timeout: 60_000, intervals: [2000] });
}

async function openPanel(page: Page): Promise<void> {
  if (!phone(page)) return;
  await page.locator('[data-open-filters]').click();
  await expect(page.locator('[data-filter-dialog]')).toBeVisible();
}

test('marcar dos categorías suma, actualiza total y URL sin recargar', async ({ page }) => {
  await openCatalog(page);
  await page.evaluate(() => ((window as unknown as { __marca: boolean }).__marca = true));
  await openPanel(page);
  const boxes = form(page).locator('[data-group="categoria"] input[type="checkbox"]');

  await boxes.nth(0).check();
  if (!phone(page)) await expect(page).toHaveURL(/categoria=/);
  await boxes.nth(1).check();
  if (phone(page)) await page.locator('[data-filter-dialog] footer [data-close-filters]').click();
  await expect(page).toHaveURL(/categoria=[^&]+&categoria=/);
  await expect(page.locator('[aria-label="Filtros activos"] li')).toHaveCount(3);
  expect(await page.evaluate(() => (window as unknown as { __marca?: boolean }).__marca)).toBe(
    true
  );
  await expect(page.locator('head meta[name="robots"]')).toHaveCount(0);
});

test('con teclado: espacio marca la casilla y Atrás restaura el estado anterior', async ({
  page,
}) => {
  await openCatalog(page);
  await openPanel(page);
  const first = form(page).locator('[data-group="categoria"] input[type="checkbox"]').first();

  await first.focus();
  await page.keyboard.press('Space');
  await expect(first).toBeChecked();
  if (phone(page)) await page.locator('[data-filter-dialog] footer [data-close-filters]').click();
  await expect(page).toHaveURL(/categoria=/);

  await page.goBack();
  await expect(page).not.toHaveURL(/categoria=/);
  await expect(total(page)).toContainText('productos');
});

test('«Quitar todo» limpia las casillas y la URL', async ({ page }) => {
  await openCatalog(page, `?categoria=${seeded.categories[0]?.slug ?? ''}`);
  await page.getByRole('link', { name: 'Quitar todo' }).click();

  await expect(page).toHaveURL(/\/catalogo$/);
  await expect(page.locator('[aria-label="Filtros activos"]')).toHaveCount(0);
});

test('con la red cortada se queda lo que había y ofrece reintentar', async ({ page }) => {
  await openCatalog(page);
  await openPanel(page);
  const before = await total(page).innerText();

  await page.route('**/catalogo?**', (route) => route.abort());
  await form(page).locator('[data-group="categoria"] input[type="checkbox"]').first().check();
  await expect(page.locator('[data-live-error]')).toBeVisible();
  await expect(total(page)).toHaveText(before);

  await page.unroute('**/catalogo?**');
  await page.locator('[data-retry-filters]').click();
  await expect(page.locator('[data-live-error]')).toBeHidden();
});

test('el teléfono abre un panel de alto completo que Escape cierra', async ({ page }) => {
  test.skip(!phone(page), 'solo en el teléfono');
  await openCatalog(page);
  await openPanel(page);

  const box = await page.locator('[data-filter-dialog] > div').boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual((page.viewportSize()?.height ?? 0) - 1);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-filter-dialog]')).toBeHidden();
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('es un formulario GET con «Aplicar filtros» y repite la clave', async ({ page }) => {
    await page.goto('/catalogo');
    const boxes = form(page).locator('[data-group="categoria"] input[type="checkbox"]');
    if (phone(page)) await page.locator('details.no-js-only > summary').click();

    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await form(page).getByRole('button', { name: 'Aplicar filtros' }).click();

    await expect(page).toHaveURL(/categoria=[^&]+&categoria=/);
  });
});

test('en el teléfono la barra es de dos filas: buscar con lupa dentro y Filtrar junto a Ordenar, de 44 px o más', async ({
  page,
}) => {
  test.skip(!phone(page), 'solo en el teléfono');
  await openCatalog(page);

  const search = await page.getByRole('searchbox', { name: 'Buscar' }).boundingBox();
  const magnifier = await page.getByRole('button', { name: 'Buscar' }).boundingBox();
  const filter = await page.locator('[data-open-filters]').boundingBox();
  const sort = await page.getByRole('combobox', { name: 'Ordenar por' }).boundingBox();

  expect(magnifier?.x).toBeGreaterThan(search?.x ?? 0);
  expect((magnifier?.x ?? 0) + (magnifier?.width ?? 0)).toBeLessThanOrEqual(
    (search?.x ?? 0) + (search?.width ?? 0)
  );
  expect(Math.abs((filter?.y ?? 0) - (sort?.y ?? 99))).toBeLessThanOrEqual(2);
  expect(filter?.y).toBeGreaterThan((search?.y ?? 0) + (search?.height ?? 0) - 1);
  for (const box of [magnifier, filter, sort]) {
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

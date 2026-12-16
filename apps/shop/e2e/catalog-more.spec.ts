import { expect, test, type Page } from '@playwright/test';
import { seedCatalog, type SeededCatalog } from './support/catalog';
import { cardBoxes, scrollToEnd } from './support/layout';

interface Seed {
  seeded: SeededCatalog;
  path: string;
}
type Get = () => Seed;

const cards = (page: Page) => page.locator('.masonry-grid h3');
const status = (page: Page) => page.locator('[data-catalog-more] [role="status"]');
const more = (page: Page) => page.getByRole('button', { name: 'Ver más modelos' });
const ROUTE = '**/catalogo/mas*';

function chunkRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on(
    'request',
    (request) => request.url().includes('/catalogo/mas') && urls.push(request.url())
  );
  return urls;
}

// Detiene las respuestas de /catalogo/mas hasta que se llame a `release`.
async function hold(page: Page): Promise<() => void> {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(ROUTE, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

// Baja hasta que haya `total` tarjetas (cada bajada trae, como mucho, una página).
async function scrollUntil(page: Page, total: number): Promise<void> {
  await expect(async () => {
    await scrollToEnd(page);
    await expect(cards(page)).toHaveCount(total, { timeout: 1500 });
  }).toPass({ timeout: 30_000 });
}

// Baja hasta que aparezca el botón «Ver más modelos» (después de tres cargas automáticas).
async function scrollUntilButton(page: Page): Promise<void> {
  await expect(async () => {
    await scrollToEnd(page);
    await expect(more(page)).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 45_000 });
}

// Un catálogo propio de este grupo de casos: se crea antes y se retira después.
function withCatalog(title: string, count: number, categories: number, define: (get: Get) => void) {
  test.describe(title, () => {
    let seed: Seed;
    test.beforeAll(async () => {
      const seeded = await seedCatalog({ count, categories });
      seed = { seeded, path: `/catalogo?categoria=${seeded.categories[0]?.slug ?? ''}` };
    });
    test.afterAll(async () => seed.seeded.cleanup());
    define(() => seed);
  });
}

function appended(get: Get): void {
  test('SF Next page appended: las 24 primeras tarjetas conservan su posición y la URL pasa a pagina=2', async ({
    page,
  }) => {
    await page.goto(get().path);
    await expect(cards(page)).toHaveCount(24);
    const before = await cardBoxes(page);

    await scrollUntil(page, 30);

    expect((await cardBoxes(page)).slice(0, 24)).toEqual(before);
    expect(page.url()).toContain('pagina=2');
  });
}

function ended(get: Get): void {
  test('SF End of catalog y SF Announcement: no se pide otra página y el foco no se mueve', async ({
    page,
  }) => {
    const requests = chunkRequests(page);
    await page.goto(get().path);

    await scrollUntil(page, 30);

    await expect(status(page)).toHaveText('Se agregaron 6 modelos. Ves 30 de 30.');
    await expect(page.getByText('Viste los 30 modelos.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Volver arriba' })).toBeVisible();
    await expect(more(page)).toBeHidden();
    expect(requests).toHaveLength(1);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });
}

function loading(get: Get): void {
  test('SF Loading: mientras llega la página se lee «Cargando más modelos…»', async ({ page }) => {
    const release = await hold(page);
    await page.goto(get().path);

    await scrollToEnd(page);

    await expect(page.getByText('Cargando más modelos…')).toBeVisible();
    release();
    await expect(cards(page)).toHaveCount(30);
  });
}

function failing(get: Get): void {
  test('SF Failed load: dice que no pudo, deja «Reintentar» y conserva las tarjetas', async ({
    page,
  }) => {
    await page.route(ROUTE, (route) => route.abort());
    await page.goto(get().path);

    await scrollToEnd(page);

    await expect(page.getByText('No pudimos cargar más modelos')).toBeVisible();
    await expect(cards(page)).toHaveCount(24);
    await page.unroute(ROUTE);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(cards(page)).toHaveCount(30);
  });
}

function filtered(get: Get): void {
  test('SF Filters kept: las tarjetas nuevas son solo de la categoría filtrada', async ({
    page,
  }) => {
    await page.goto(get().path);

    await scrollUntil(page, 30);

    const names = (await cards(page).allTextContents()).map((name) => name.trim());
    const own = new Set(get().seeded.categories[0]?.products);
    expect(names.every((name) => own.has(name))).toBe(true);
  });
}

function footerReachable(get: Get): void {
  test('SF Footer reachable: tras tres cargas automáticas hay un botón y debajo el pie', async ({
    page,
  }) => {
    await page.goto(get().path);

    await scrollUntilButton(page);

    await expect(cards(page)).toHaveCount(96);
    await scrollToEnd(page);
    await expect(page.getByRole('contentinfo')).toBeInViewport();
  });
}

function tapped(get: Get): void {
  test('SF Focus after a tap y SF Loading: el botón se inactiva y el foco pasa a la primera tarjeta nueva', async ({
    page,
  }) => {
    const requests = chunkRequests(page);
    await page.goto(get().path);
    await scrollUntilButton(page);
    const release = await hold(page);

    await more(page).focus();
    await page.keyboard.press('Enter');
    const busy = page.getByRole('button', { name: 'Cargando más modelos…' });
    await expect(busy).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter');
    release();

    await expect(cards(page)).toHaveCount(100);
    expect(requests).toHaveLength(4);
    const focused = await page.evaluate(() => document.activeElement?.closest('h3')?.textContent);
    expect(focused?.trim()).toBe((await cards(page).nth(96).textContent())?.trim());
  });
}

function savedPage(get: Get): void {
  test('el catálogo no impide guardar la página: sin Cache-Control no-store', async ({
    request,
  }) => {
    const response = await request.get(get().path);

    expect(response.headers()['cache-control'] ?? '').not.toContain('no-store');
  });
}

function backFromProduct(get: Get): void {
  test('SF Back from a product: al volver quedan las mismas tarjetas y la misma posición', async ({
    page,
  }) => {
    await page.goto(get().path);
    await scrollUntil(page, 48);
    // La tarjeta se deja a la vista antes de medir: así el clic no mueve la página y la posición es la de salida.
    await page.evaluate(() => window.scrollTo(0, 2000));
    await cards(page).nth(20).scrollIntoViewIfNeeded();
    const scrollY = await page.evaluate(() => window.scrollY);

    await cards(page).nth(20).locator('a').click();
    await expect(page).toHaveURL(/\/p\//);
    await page.goBack();

    // Con o sin caché de ida y vuelta: o se restaura la página tal cual, o se repone desde el historial.
    await expect(cards(page)).toHaveCount(48);
    // Sin la caché de ida y vuelta la posición se repone un instante después de las tarjetas.
    await expect
      .poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scrollY))
      .toBeLessThanOrEqual(2);
  });
}

withCatalog('30 modelos: siguiente página y fin', 30, 1, (get) => {
  appended(get);
  ended(get);
  loading(get);
});
withCatalog('30 modelos: carga que falla', 30, 1, failing);
withCatalog('60 modelos en 2 categorías', 60, 2, filtered);
withCatalog('100 modelos', 100, 1, (get) => {
  footerReachable(get);
  tapped(get);
});
withCatalog('50 modelos: volver desde un producto', 50, 1, (get) => {
  savedPage(get);
  backFromProduct(get);
});

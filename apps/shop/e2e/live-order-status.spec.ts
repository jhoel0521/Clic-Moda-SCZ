import { expect, test, type Page } from '@playwright/test';
import { managerApi, seedCatalog, type SeededCatalog } from './support/catalog';
import { horizontalOverflow } from './support/layout';
import { advance, placeOrder, productPathIn, setDeliveryMode } from './support/orders';

// El pedido en vivo en el teléfono (360 px): el equipo cambia el estado y la página lo dice sola, en 5 segundos o
// menos y sin recargar. Corre solo en el proyecto móvil y hace 4 pedidos (la API deja 20 por IP cada 10 minutos).
const FIVE_SECONDS = { timeout: 5000 };
const MARK = '__sinRecargar';
let seeded: SeededCatalog;
let product = '';

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 1, stock: 20 });
});

test.afterAll(async () => {
  await seeded.cleanup();
});

const status = (page: Page) => page.locator('[data-live="status"]');

// Abre un pedido de recojo y espera a que la conexión en vivo haya respondido: desde ahí, lo que cambie llega por
// el aviso. La lectura de cada 10 s todavía no pudo ocurrir (la página lleva menos de 10 s abierta).
async function openOrder(page: Page): Promise<number> {
  await page.setViewportSize({ width: 360, height: 740 });
  product ||= await productPathIn(page, seeded.categories[0]?.slug ?? '');
  const live = page.waitForResponse((response) => response.url().endsWith('/vivo'));
  await placeOrder(page, product);
  await live;
  await page.evaluate((mark) => Reflect.set(window, mark, true), MARK);
  return Date.now();
}

// «Sin recargar»: la marca que se dejó en `window` sigue ahí, y sin pasar por la lectura de cada 10 s.
async function expectLive(page: Page, openedAt: number): Promise<void> {
  expect(await page.evaluate((mark) => Reflect.get(window, mark), MARK), 'se recargó').toBe(true);
  expect(Date.now() - openedAt, 'llegó por la lectura periódica, no por el aviso').toBeLessThan(
    9000
  );
  expect(await horizontalOverflow(page), 'desborde horizontal').toBeLessThanOrEqual(0);
}

test('SK From paid to delivered without reloading: Listo para recoger y Entregado en 5 s', async ({
  page,
}) => {
  const openedAt = await openOrder(page);
  const api = await managerApi();
  await advance(api, page, 'confirm-payment');
  await expect(status(page)).toContainText('Pagado', FIVE_SECONDS);
  await advance(api, page, 'prepared');
  await expect(status(page)).toContainText('Listo para recoger', FIVE_SECONDS);
  await advance(api, page, 'delivered');
  await expect(status(page)).toContainText('Entregado', FIVE_SECONDS);
  await expect(page.locator('[data-live-note]')).toBeEmpty();
  await expectLive(page, openedAt);
});

test('SK Delivery mode changed by the team: dice «Entrega a domicilio» sin recargar', async ({
  page,
}) => {
  const openedAt = await openOrder(page);
  await advance(await managerApi(), page, 'confirm-payment');
  await expect(page.locator('[data-live="mode"]')).toHaveText('Recojo en el showroom');
  await setDeliveryMode(await managerApi(), page, 'DELIVERY');
  await expect(page.locator('[data-live="mode"]')).toHaveText('Entrega a domicilio', FIVE_SECONDS);
  await expectLive(page, openedAt);
});

// Chromium sin ventana no cambia `visibilityState` al poner otra pestaña al frente: se redefine en la página y se
// lanza `visibilitychange`, que es lo único que el guion escucha.
const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

test('SK Back to the tab: el estado que cambió con la pestaña oculta se ve en 5 s', async ({
  page,
}) => {
  const openedAt = await openOrder(page);
  await expect(status(page)).toHaveAttribute('data-status', 'RESERVED');
  await setVisibility(page, 'hidden');
  await advance(await managerApi(), page, 'confirm-payment');
  await page.waitForTimeout(1500);
  await expect(status(page), 'oculta, la página no lee').toHaveAttribute('data-status', 'RESERVED');
  await setVisibility(page, 'visible');
  await expect(status(page)).toContainText('Pagado', FIVE_SECONDS);
  await expectLive(page, openedAt);
});

test('SK Focus is kept: el foco sigue en el enlace al catálogo y la pantalla no salta', async ({
  page,
}) => {
  const openedAt = await openOrder(page);
  const catalog = page.getByRole('link', { name: 'Buscar en el catálogo' });
  await page.evaluate(() => window.scrollTo({ top: 80, behavior: 'instant' }));
  await catalog.focus();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await advance(await managerApi(), page, 'confirm-payment');
  await expect(status(page)).toContainText('Pagado', FIVE_SECONDS);
  await expect(catalog).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await expectLive(page, openedAt);
});

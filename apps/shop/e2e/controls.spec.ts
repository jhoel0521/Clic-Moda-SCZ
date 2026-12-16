import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { managerApi, seedCatalog, type SeededCatalog } from './support/catalog';
import { measureControls } from './support/measure';

// Medidas de la tienda en el teléfono (360 y 390 px de ancho): sin desplazamiento horizontal, ningún control de menos
// de 44 × 44 px y 8 px entre vecinos, en la página del pedido en sus estados, el detalle con un nombre largo y las
// páginas de la cuenta. Corre solo en el proyecto móvil.
const WIDTHS = [360, 390] as const;
const LONG_NAME = 'Bota de cuero genuino con taco ancho y suela de goma 60';
let seeded: SeededCatalog;
let product = '';

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 1, stock: 20, longName: LONG_NAME });
});

test.afterAll(async () => {
  await seeded.cleanup();
});

async function assertMeasures(page: Page, label: string): Promise<void> {
  const report = await measureControls(page);
  expect(report.overflow, `${label}: desplazamiento horizontal`).toBeLessThanOrEqual(0);
  expect(report.small, `${label}: controles menores de 44 px`).toEqual([]);
  expect(report.tight, `${label}: controles a menos de 8 px`).toEqual([]);
}

async function atWidths(page: Page, path: string): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);
    await assertMeasures(page, `${path} a ${width} px`);
  }
}

async function productOf(page: Page): Promise<string> {
  if (!product) {
    await page.goto(`/catalogo?categoria=${seeded.categories[0]?.slug ?? ''}`);
    product = (await page.locator('.masonry-grid h3 a').first().getAttribute('href')) ?? '';
  }
  return product;
}

test('el detalle con un nombre de 60 caracteres cabe y sus controles se alcanzan', async ({
  page,
}) => {
  await atWidths(page, await productOf(page));
});

async function placeOrder(page: Page): Promise<string> {
  await page.goto(await productOf(page));
  await page.getByRole('button', { name: 'Agregar al carrito' }).first().click();
  await page.getByLabel('Tu nombre').fill('Clienta de prueba');
  await page.getByLabel('Tu WhatsApp').fill('71234567');
  await page.getByLabel('Recojo en el showroom').check();
  await page.getByRole('button', { name: /Confirmar/ }).click();
  await expect(page).toHaveURL(/\/pedido\//);
  return new URL(page.url()).pathname;
}

async function advance(api: APIRequestContext, path: string, action: string): Promise<void> {
  const id = path.split('/').pop();
  const response = await api.post(`/orders/${id}/${action}`, { data: {} });
  expect(response.ok(), `${action} del pedido`).toBe(true);
}

test('/pedido/<id> apartado y pagado: cabe y sus controles se alcanzan', async ({ page }) => {
  const path = await placeOrder(page);
  await atWidths(page, path);

  await advance(await managerApi(), path, 'confirm-payment');
  await atWidths(page, path);
});

test('/pedido/<id> cancelado: cabe y sus controles se alcanzan', async ({ page }) => {
  const path = await placeOrder(page);
  await advance(await managerApi(), path, 'cancel');
  await atWidths(page, path);
});

// ---- Cuenta con sesión ----

async function createAccount(page: Page): Promise<void> {
  const email = `medida-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@shop-e2e.local`;
  await page.goto('/cuenta/crear');
  await page.getByLabel('Tu correo').fill(email);
  await page.getByLabel('Tu contraseña').fill('ClaveSegura-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).not.toHaveURL(/\/cuenta\/crear/);
}

test('las páginas de la cuenta cabe y sus controles se alcanzan, con y sin sesión', async ({
  page,
}) => {
  await atWidths(page, '/cuenta/entrar');
  await atWidths(page, '/cuenta/crear');
  await createAccount(page);
  for (const path of [
    '/cuenta',
    '/cuenta/perfil',
    '/cuenta/datos',
    '/cuenta/pedidos',
    '/cuenta/deseos',
  ])
    await atWidths(page, path);
});

test('el detalle con sesión: «Guardar en mi lista» queda por encima de la barra fija, sin taparse', async ({
  page,
}) => {
  await createAccount(page);
  await atWidths(page, await productOf(page));
  const save = page.getByRole('button', { name: /Guardar en mi lista/ });
  await save.scrollIntoViewIfNeeded();
  const box = await save.boundingBox();
  const barTop = await page.evaluate(() =>
    Math.min(
      ...[...document.querySelectorAll<HTMLElement>('[class*="fixed"][class*="bottom-0"]')].map(
        (el) => el.getBoundingClientRect().top
      )
    )
  );
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(barTop - 8);
});

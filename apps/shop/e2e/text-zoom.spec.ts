import { expect, test, type Page } from '@playwright/test';
import { seedCatalog, type SeededCatalog } from './support/catalog';
import {
  clippedTabs,
  coveredControls,
  horizontalOverflow,
  overflowingElements,
} from './support/layout';

// Con la letra del navegador al 200 %: sin desplazamiento horizontal, nada pasa del borde y ningún control queda tapado.
// Corre en los dos proyectos: el ancho es el de la ventana de cada uno (360 y 1280 px).
let seeded: SeededCatalog;
let catalogPath = '';

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 4, stock: 5 });
  catalogPath = `/catalogo?categoria=${seeded.categories[0]?.slug ?? ''}`;
});

test.afterAll(async () => {
  await seeded.cleanup();
});

async function zoom(page: Page): Promise<void> {
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
}

async function assertReadable(page: Page, name: string): Promise<void> {
  await zoom(page);
  expect(await overflowingElements(page), `${name}: elementos fuera de la ventana`).toEqual([]);
  expect(await horizontalOverflow(page), `${name}: desplazamiento horizontal`).toBeLessThanOrEqual(
    0
  );
  expect(await clippedTabs(page), `${name}: pestañas de abajo cortadas`).toEqual([]);
  expect(await coveredControls(page), `${name}: controles tapados`).toEqual([]);
}

async function productPath(page: Page): Promise<string> {
  await page.goto(catalogPath);
  const href = await page.locator('.masonry-grid h3 a').first().getAttribute('href');
  return href ?? '/catalogo';
}

for (const path of [
  '/',
  '/contacto',
  '/privacidad',
  '/carrito',
  '/cuenta/entrar',
  '/cuenta/crear',
]) {
  test(`al 200 %: ${path} se lee entera`, async ({ page }) => {
    await page.goto(path);

    await assertReadable(page, path);
  });
}

test('al 200 %: el catálogo y la ficha del producto se leen enteros', async ({ page }) => {
  const product = await productPath(page);
  await assertReadable(page, 'catálogo');

  await page.goto(product);
  await assertReadable(page, 'ficha');
});

async function fillCheckout(page: Page): Promise<void> {
  await page.getByLabel('Tu nombre').fill('Clienta de prueba');
  await page.getByLabel('Tu WhatsApp').fill('71234567');
  await page.getByLabel('Recojo en el showroom').check();
}

test('al 200 %: el carrito, los datos del pedido y el estado del pedido se leen enteros', async ({
  page,
}) => {
  await page.goto(await productPath(page));
  await page.getByRole('button', { name: 'Agregar al carrito' }).first().click();
  await expect(page.getByRole('heading', { name: 'Confirma tu pedido' })).toBeVisible();
  await assertReadable(page, 'carrito y datos del pedido');

  await fillCheckout(page);
  await page.getByRole('button', { name: /Confirmar/ }).click();
  await expect(page).toHaveURL(/\/pedido\//);
  await assertReadable(page, 'estado del pedido');
});

async function createAccount(page: Page): Promise<void> {
  const email = `zoom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@shop-e2e.local`;
  await page.goto('/cuenta/crear');
  await page.getByLabel('Tu correo').fill(email);
  await page.getByLabel('Tu contraseña').fill('ClaveSegura-2026');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).not.toHaveURL(/\/cuenta\/crear/);
}

test('al 200 %: la cuenta con sesión (inicio, datos, pedidos y lista) se lee entera', async ({
  page,
}) => {
  await createAccount(page);
  for (const path of ['/cuenta', '/cuenta/datos', '/cuenta/pedidos', '/cuenta/deseos']) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await assertReadable(page, path);
  }
});

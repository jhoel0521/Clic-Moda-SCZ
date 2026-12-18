import { expect, test, type Page } from '@playwright/test';
import { seedCatalog, type SeededCatalog } from './support/catalog';
import { completeProfile, createAccount, placeOrder, productPathIn } from './support/orders';

// El pedido y la cuenta en el teléfono (360 px): pedidos hechos antes de crear la cuenta y un pedido hecho en otro
// teléfono. Corre solo en el proyecto móvil y hace 3 pedidos y 2 cuentas (los límites por IP de la API son 20 y 30).
let seeded: SeededCatalog;
let product = '';

test.beforeAll(async () => {
  seeded = await seedCatalog({ count: 1, stock: 20 });
});

test.afterAll(async () => {
  await seeded.cleanup();
});

async function productOf(page: Page): Promise<string> {
  product ||= await productPathIn(page, seeded.categories[0]?.slug ?? '');
  return product;
}

const orderCode = (page: Page): Promise<string> => page.locator('h1').first().innerText();

test('SAP Two orders made before creating the account: los dos aparecen en Mis pedidos', async ({
  page,
}) => {
  await placeOrder(page, await productOf(page));
  const first = await orderCode(page);
  await placeOrder(page, await productOf(page));
  const second = await orderCode(page);
  expect(second).not.toBe(first);

  await createAccount(page);
  await completeProfile(page);
  await page.goto('/cuenta/pedidos');
  await expect(page.getByRole('link', { name: new RegExp(first) })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(second) })).toBeVisible();
});

test('SK Order made on another phone: «Agregar a mi cuenta» lo deja en Mis pedidos', async ({
  browser,
  baseURL,
}) => {
  const options = { baseURL: baseURL ?? '', viewport: { width: 360, height: 740 } };
  const phone = await browser.newContext(options);
  const mine = await browser.newContext(options);
  try {
    const other = await phone.newPage();
    const link = await placeOrder(other, await productOf(other));
    const code = await orderCode(other);

    const page = await mine.newPage();
    await createAccount(page);
    await completeProfile(page);
    await page.goto(link);
    await page.getByRole('button', { name: 'Agregar a mi cuenta' }).click();
    await expect(page.getByText('Este pedido está en tu cuenta')).toBeVisible();
    await page.goto('/cuenta/pedidos');
    await expect(page.getByRole('link', { name: new RegExp(code) })).toBeVisible();
  } finally {
    await phone.close();
    await mine.close();
  }
});

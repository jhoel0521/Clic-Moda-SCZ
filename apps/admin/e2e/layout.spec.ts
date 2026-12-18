import { expect, test } from '@playwright/test';
import { overflowOf } from './support/board';
import { seedBigOrder } from './support/dispatch';
import { AUTH } from './support/session';

test.use({ storageState: AUTH.gerente });

// 360 px: la página nunca se desplaza en horizontal (la matriz sí lo hace, pero dentro de su propio contenedor).
const PATHS = ['/', '/categorias', '/productos', '/productos/nuevo', '/productos/tipos'];
const ORDER_PATHS = ['/despacho', '/pedidos', '/clientas', '/casos'];

for (const path of [...PATHS, ...ORDER_PATHS]) {
  test(`${path} no se desborda a 360 px`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');

    expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  });
}

test('AO Phone width — la página de un pedido con tres modelos y textos largos no se desborda a 360 px', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const order = await seedBigOrder();

  await page.goto(`/pedidos/${order.id}`);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-order-title]')).toHaveText(order.code);

  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
});

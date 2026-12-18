import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { asRole, AUTH, createProduct, unique } from './support/session';
import { newPage, openBoard } from './support/board';
import { placeHeld, seedBoard } from './support/dispatch';
import { closeByApi, openOrder, refundBlock } from './support/order-page';

async function openModel(page: Page, name: string) {
  await page.goto('/productos');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Buscar por modelo o SKU').fill(name);
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: /^Talla 38 Negro/ }).click();
}

test('Atención solo consulta: no ve botones de modificar', async ({ browser }) => {
  const name = unique('Bota atención');
  await createProduct(await asRole('gerente'), name);
  const context = await browser.newContext({ storageState: AUTH.atencion });
  const page = await context.newPage();

  await openModel(page, name);

  await expect(page.getByRole('button', { name: 'Ingresar' })).toHaveCount(0);
  await expect(page.getByLabel('Mismo precio para todas las variantes (Bs)')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Registrar modelo/ })).toHaveCount(0);
  await context.close();
});

test('Despacho mueve el stock pero no cambia precios ni registra modelos', async ({ browser }) => {
  const name = unique('Bota despacho');
  await createProduct(await asRole('gerente'), name);
  const context = await browser.newContext({ storageState: AUTH.despacho });
  const page = await context.newPage();

  await openModel(page, name);

  await expect(page.getByRole('button', { name: 'Ingresar' })).toBeVisible();
  await expect(page.getByLabel('Mismo precio para todas las variantes (Bs)')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Registrar modelo/ })).toHaveCount(0);
  await context.close();
});

test('DB Board open to the 3 roles — los tres roles leen el tablero y sin sesión responde 401', async ({
  browser,
  playwright,
  baseURL,
}) => {
  await seedBoard([{ mode: 'PICKUP' }]); // sin un pedido abierto el tablero no pinta columnas
  for (const role of ['gerente', 'atencion', 'despacho'] as const) {
    const api = await asRole(role);
    expect((await api.get('/api/orders/dispatch')).status()).toBe(200);
    await api.dispose();
    const page = await openBoard(browser, { role });
    await expect(page.getByRole('heading', { name: 'Despacho', level: 1 })).toBeAttached();
    await page.context().close();
  }
  const anonymous = await playwright.request.newContext({ baseURL });
  expect((await anonymous.get('/api/orders/dispatch')).status()).toBe(401);
  await anonymous.dispose();
});

test('DB Despacho cannot close with a return — «POST /orders/:id/return» responde 403', async () => {
  const [order] = await seedBoard([{ mode: 'PICKUP', steps: ['prepared'] }]);
  const api = await asRole('despacho');

  const response = await api.post(`/api/orders/${order.id}/return`, {
    data: { reason: 'NOT_DELIVERED', restockLines: [] },
  });

  expect(response.status()).toBe(403);
  await api.dispose();
});

test('AO Despacho reads a refund — las rutas de devoluciones le responden 403 y la página no le da botones', async ({
  browser,
}) => {
  const [order] = await seedBoard([{ mode: 'PICKUP' }]);
  await closeByApi(order.id);
  const api = await asRole('despacho');
  const key = randomUUID();

  const tries = [
    api.post(`/api/orders/${order.id}/refunds`, { data: { no: 2, kind: 'EXTRA', amountCents: 100, note: 'Prueba' } }),
    api.post(`/api/orders/${order.id}/refunds/1/done`, { data: { amountCents: 100, method: 'QR', key } }),
    api.post(`/api/orders/${order.id}/refunds/1/void`, { data: { note: 'Prueba', key } }),
    api.post(`/api/orders/${order.id}/refunds/1/reopen`, { data: { at: new Date().toISOString() } }),
  ];
  for (const response of await Promise.all(tries)) expect(response.status()).toBe(403);
  await api.dispose();
  const page = await openOrder(browser, 'despacho', order);

  await expect(refundBlock(page).getByText(/^Por devolver Bs /)).toBeVisible();
  await expect(refundBlock(page).getByRole('button')).toHaveCount(0);
  await page.context().close();
});

test('AO Despacho opens an unpaid order — un pedido apartado dice «No encontramos este pedido»', async ({
  browser,
}) => {
  const held = await placeHeld();
  const page = await newPage(browser, 'despacho');

  await page.goto(`/pedidos/${held.id}`);
  await page.waitForLoadState('networkidle');

  await expect(page.getByText('No encontramos este pedido')).toBeVisible();
  await page.context().close();
});

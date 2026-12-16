import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { asRole, AUTH, createProduct, createWebOrder, receiveStock, unique, uniquePhone } from './support/session';

interface Placed {
  id: string;
  code: string;
}

// Un pedido web de recojo y otro a domicilio, pagados por Atención por la API.
async function seedPaidOrders(): Promise<{ pickup: Placed; home: Placed }> {
  const gerente = await asRole('gerente');
  const { sku, variantId } = await createProduct(gerente, unique('Sandalia despacho'));
  await receiveStock(gerente, variantId, 3);
  await gerente.dispose();
  const pickup = await createWebOrder(sku, uniquePhone(), 'PICKUP');
  const home = await createWebOrder(sku, uniquePhone(), 'DELIVERY');
  await pay(pickup.id);
  await pay(home.id);
  return { pickup, home };
}

async function pay(id: string): Promise<void> {
  const api = await asRole('atencion');
  expect((await api.post(`/api/orders/${id}/confirm-payment`)).status()).toBeLessThan(300);
  await expect
    .poll(async () => (await (await api.get(`/api/orders/${id}`)).json()).status, { timeout: 20_000 })
    .toBe('PAID');
  await api.dispose();
}

async function openDispatch(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext({ storageState: AUTH.despacho })).newPage();
  await page.goto('/pedidos');
  await page.waitForLoadState('networkidle'); // la isla de React ya está activa
  return page;
}

const detail = (page: Page) => page.getByRole('dialog', { name: 'Detalle del pedido' });
const row = (page: Page, order: Placed) => page.getByRole('button', { name: new RegExp(`${order.code}\\b`) });
const filter = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Pasos de la entrega' }).getByRole('link', { name });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function close(page: Page): Promise<void> {
  await detail(page).getByRole('button', { name: 'Cerrar' }).click();
  await expect(detail(page)).toHaveCount(0);
}

async function markPrepared(page: Page, order: Placed): Promise<void> {
  await row(page, order).click();
  await detail(page).getByRole('button', { name: 'Marcar preparado' }).click();
  await expect(detail(page).getByRole('button', { name: 'Marcar entregado' })).toBeFocused();
  await close(page);
}

async function addAddress(page: Page, order: Placed): Promise<void> {
  await row(page, order).click();
  await expect(detail(page).getByText('Falta la dirección de entrega. Pídela por el chat.')).toBeVisible();
  await detail(page).getByRole('button', { name: 'Agregar dirección de entrega' }).click();
  await detail(page).getByLabel('Dirección de entrega').fill('Calle Sucre 123, Equipetrol');
  await detail(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(detail(page).getByRole('button', { name: 'Marcar preparado' })).toBeVisible();
  await close(page);
}

async function deliver(page: Page, order: Placed): Promise<void> {
  await row(page, order).click();
  await detail(page).getByRole('button', { name: 'Marcar entregado' }).click();
  const ask = page.getByRole('dialog', { name: /ya recibió el pedido/ });
  await ask.getByRole('button', { name: 'Marcar entregado' }).click();
  await expect(detail(page).getByText(/^Entregado el \d\d\/\d\d, \d\d:\d\d$/)).toBeVisible();
  await expect(detail(page).getByRole('button', { name: 'Marcar entregado' })).toHaveCount(0);
  await close(page);
}

test('Despacho prepara y entrega dos pedidos desde el teléfono', async ({ browser }) => {
  const { pickup, home } = await seedPaidOrders();
  const page = await openDispatch(browser);

  await expect(filter(page, 'Por preparar')).toHaveAttribute('aria-current', 'page');
  await expect(row(page, pickup)).toBeVisible();
  await expect(row(page, home)).toBeVisible();
  await addAddress(page, home);
  await markPrepared(page, home);
  await markPrepared(page, pickup);
  await filter(page, 'Preparados').click();
  await expect(row(page, pickup)).toBeVisible();
  await deliver(page, pickup);
  await filter(page, 'Entregados').click();
  await expect(row(page, pickup)).toBeVisible();
  await page.context().close();
});

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

test('la pantalla de Despacho cabe a 360 px: filtros y acción principal de 44 px, a 8 px entre sí', async ({
  browser,
}) => {
  const { pickup } = await seedPaidOrders();
  const page = await openDispatch(browser);

  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const names = ['Por preparar', 'Preparados', 'Entregados'];
  const boxes = await Promise.all(names.map((name) => box(filter(page, name))));
  for (const [index, found] of boxes.entries()) {
    expect(found.height).toBeGreaterThanOrEqual(44);
    const next = boxes[index + 1];
    if (next) expect(next.x - (found.x + found.width)).toBeGreaterThanOrEqual(8);
  }
  await row(page, pickup).click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.context().close();
});

test('«Marcar preparado» mide 44 px y ocupa el ancho del bloque en el teléfono', async ({ browser }) => {
  const { pickup } = await seedPaidOrders();
  const page = await openDispatch(browser);

  await row(page, pickup).click();
  const mark = await box(detail(page).getByRole('button', { name: 'Marcar preparado' }));
  const block = await box(detail(page).getByRole('region', { name: 'Entrega' }));

  expect(mark.height).toBeGreaterThanOrEqual(44);
  expect(mark.width).toBeGreaterThanOrEqual(block.width - 40);
  await page.context().close();
});

test('Despacho ve solo la pestaña «Pagados» en el teléfono', async ({ browser }) => {
  const page = await openDispatch(browser);

  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'Pagados', selected: true })).toBeVisible();
  await page.context().close();
});

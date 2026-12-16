import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  asRole,
  AUTH,
  createProduct,
  createWebOrder,
  receiveStock,
  unique,
  uniquePhone,
  type Role,
} from './support/session';

interface Placed {
  id: string;
  name: string;
  code: string;
}

// Registra un modelo con stock y un pedido web de un par con un teléfono propio.
async function placeOrder(): Promise<Placed> {
  const name = unique('Sandalia flujo');
  const api = await asRole('gerente');
  const { sku, variantId } = await createProduct(api, name);
  await receiveStock(api, variantId, 2);
  const order = await createWebOrder(sku, uniquePhone());
  await api.dispose();
  return { id: order.id, name, code: order.code };
}

interface Hold {
  orders: number;
  pairs: number;
  limit: number;
}

// Lo que ya hay apartado desde la web: otros recorridos dejan pedidos, así que se compara antes y después.
async function holdNow(): Promise<Hold> {
  const api = await asRole('atencion');
  const body = await (await api.get('/api/orders')).json();
  await api.dispose();
  return body.webHold ?? { orders: 0, pairs: 0, limit: 0 };
}

async function act(id: string, action: 'confirm-payment' | 'cancel'): Promise<void> {
  const api = await asRole('atencion');
  const response = await api.post(`/api/orders/${id}/${action}`);
  expect(response.status()).toBeLessThan(300);
  await api.dispose();
}

async function openAs(browser: Browser, role: Role, path = '/pedidos'): Promise<Page> {
  const page = await (await browser.newContext({ storageState: AUTH[role] })).newPage();
  await page.goto(path);
  await page.waitForLoadState('networkidle'); // la isla de React ya está activa
  return page;
}

const detail = (page: Page) => page.getByRole('dialog', { name: 'Detalle del pedido' });

test('un pedido web aparece en «Esperando pago» y el volumen cuenta su par', async ({ browser }) => {
  const before = await holdNow();
  const order = await placeOrder();
  const page = await openAs(browser, 'atencion');

  await expect(page.getByRole('tab', { name: 'Esperando pago', selected: true })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(order.code) })).toBeVisible();
  const orders = before.orders + 1;
  const hold = page.getByText(/^Apartados sin pago desde la web: /);
  await expect(hold).toContainText(`${before.pairs + 1} de `);
  await expect(hold).toContainText(`en ${orders} ${orders === 1 ? 'pedido' : 'pedidos'}`);
  await act(order.id, 'cancel');
  await page.context().close();
});

test('Atención busca «sandalia», abre el pedido, confirma el pago y ve «Pagado»', async ({ browser }) => {
  const order = await placeOrder();
  const page = await openAs(browser, 'atencion');

  await page.getByLabel('Buscar por código, teléfono, nombre o producto').fill(order.name);
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('tab', { name: 'Todos', selected: true })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(order.code) }).click();
  await detail(page).getByRole('button', { name: 'Confirmar pago' }).click();
  await page.getByRole('dialog', { name: 'Confirmar pago' }).getByRole('button', { name: 'Confirmar pago' }).click();

  await expect(detail(page).getByText('Pagado', { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.context().close();
});

test('Atención ve «Confirmar pago» y «Cancelar pedido» en un pedido apartado', async ({ browser }) => {
  const order = await placeOrder();
  const page = await openAs(browser, 'atencion', `/pedidos?pedido=${order.id}`);

  await expect(detail(page).getByRole('button', { name: 'Confirmar pago' })).toBeVisible();
  await expect(detail(page).getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
  await act(order.id, 'cancel');
  await page.context().close();
});

test('Despacho ve solo «Pagados», con «Abrir chat» y sin «Confirmar pago» ni «Cancelar pedido»', async ({
  browser,
}) => {
  const order = await placeOrder();
  await act(order.id, 'confirm-payment');
  const page = await openAs(browser, 'despacho');

  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'Pagados', selected: true })).toBeVisible();
  await expect(page.getByText(/Apartados sin pago/)).toHaveCount(0);
  await page.getByRole('button', { name: new RegExp(order.code) }).click();
  await expect(detail(page).getByRole('link', { name: 'Abrir chat' })).toBeVisible();
  await expect(detail(page).getByRole('button', { name: /Confirmar pago|Cancelar pedido/ })).toHaveCount(0);
  await page.context().close();
});

test('la ruta /api/orders sin sesión responde 401', async ({ playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });

  expect((await anonymous.get('/api/orders')).status()).toBe(401);
  await anonymous.dispose();
});

test('a 360 px la pantalla de pedidos no se desplaza en horizontal', async ({ browser }) => {
  const page = await openAs(browser, 'atencion');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  expect(overflow).toBeLessThanOrEqual(0);
  await page.context().close();
});

test('sin sesión, /pedidos lleva a iniciar sesión y después vuelve a /pedidos', async ({ browser }, info) => {
  test.skip(info.project.name !== 'escritorio', 'un solo inicio de sesión por corrida (límite de intentos)');
  const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();

  await page.goto('/pedidos');
  await expect(page).toHaveURL(/\/login\?next=%2Fpedidos/);
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Correo').fill('atencion@flows.local');
  await page.getByLabel('Contraseña', { exact: true }).fill('FlowsTestPassword1');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page).toHaveURL(/\/pedidos$/);
  await page.context().close();
});

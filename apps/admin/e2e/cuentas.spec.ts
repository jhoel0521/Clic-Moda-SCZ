import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  asRole,
  AUTH,
  createCustomerAccount,
  createProduct,
  createWebOrder,
  receiveStock,
  unique,
  uniqueCustomer,
  type Role,
} from './support/session';

interface Seeded {
  email: string;
  phone: string;
}

// Una cuenta nueva con nombre y WhatsApp, sin validar.
async function seedAccount(): Promise<Seeded> {
  const { email, phone } = uniqueCustomer();
  await createCustomerAccount({ email, phone, name: 'Ana Flujo' });
  return { email, phone };
}

async function openAs(browser: Browser, role: Role, viewport?: { width: number; height: number }): Promise<Page> {
  const page = await (await browser.newContext({ storageState: AUTH[role], viewport })).newPage();
  await page.goto('/cuentas');
  await page.waitForLoadState('networkidle'); // la isla de React ya está activa
  return page;
}

async function search(page: Page, text: string): Promise<void> {
  await page.getByLabel('Correo o WhatsApp').fill(text);
  await page.getByRole('button', { name: 'Buscar' }).click();
}

const row = (page: Page, email: string) => page.getByRole('listitem').filter({ hasText: email });

test('Atención crea un enlace: vencimiento, dirección, «Copiar» y «Enviar por WhatsApp»', async ({ browser }) => {
  const { email } = await seedAccount();
  const page = await openAs(browser, 'atencion');

  await search(page, email);
  await row(page, email).getByRole('button', { name: 'Crear enlace' }).click();

  const card = row(page, email);
  await expect(card.getByText(/^Vence a las \d{2}:\d{2}$/)).toBeVisible();
  await expect(card.getByText(/\/cuenta\/nueva-clave\?t=/)).toBeVisible();
  await expect(card.getByRole('button', { name: 'Copiar' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Enviar por WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/591/
  );
  await expect(card.getByText(/Mándalo solo al WhatsApp de la cuenta/)).toBeVisible();
  await page.context().close();
});

// Un pedido web sin cuenta hecho con ese número: la validación lo pasa al historial de la cuenta.
async function placeOrderFor(phone: string): Promise<string> {
  const api = await asRole('gerente');
  const { sku, variantId } = await createProduct(api, unique('Sandalia cuenta'));
  await receiveStock(api, variantId, 2);
  const order = await createWebOrder(sku, phone);
  await api.dispose();
  return order.id;
}

test('Atención valida el WhatsApp y el pedido hecho con ese número pasa a la cuenta', async ({ browser }) => {
  const { email, phone } = await seedAccount();
  const orderId = await placeOrderFor(phone);
  const page = await openAs(browser, 'atencion');

  await search(page, phone);
  await expect(row(page, email).getByText('Sin validar')).toBeVisible();
  await row(page, email).getByRole('button', { name: 'Validar WhatsApp' }).click();

  await expect(row(page, email).getByText('Validado', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'WhatsApp validado. 1 pedido pasó a su historial'
  );
  const api = await asRole('atencion');
  await api.post(`/api/orders/${orderId}/cancel`);
  await api.dispose();
  await page.context().close();
});

test('el Gerente borra la cuenta y deja de aparecer', async ({ browser }) => {
  const { email } = await seedAccount();
  const page = await openAs(browser, 'gerente');

  await search(page, email);
  await row(page, email).getByRole('button', { name: 'Borrar cuenta' }).click();
  const dialog = page.getByRole('dialog', { name: 'Borrar cuenta' });
  await expect(dialog.getByText(email)).toBeVisible();
  await dialog.getByRole('button', { name: 'Borrar cuenta' }).click();

  await expect(page.getByText('No hay cuentas con ese correo o WhatsApp')).toBeVisible();
  await expect(row(page, email)).toHaveCount(0);
  await page.context().close();
});

test('Atención no ve «Borrar cuenta»', async ({ browser }) => {
  const { email } = await seedAccount();
  const page = await openAs(browser, 'atencion');

  await search(page, email);

  await expect(row(page, email).getByRole('button', { name: 'Crear enlace' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Borrar cuenta' })).toHaveCount(0);
  await page.context().close();
});

test('Despacho no ve «Cuentas» y /cuentas lo lleva al inicio', async ({ browser }) => {
  const page = await openAs(browser, 'despacho');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Cuentas' })).toHaveCount(0);
  await page.context().close();
});

test('a 360 px la pantalla de cuentas con un resultado no se desplaza en horizontal', async ({ browser }) => {
  const { email } = await seedAccount();
  const page = await openAs(browser, 'atencion', { width: 360, height: 740 });

  await search(page, email);
  await row(page, email).getByRole('button', { name: 'Crear enlace' }).click();
  await expect(row(page, email).getByText(/^Vence a las/)).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  expect(overflow).toBeLessThanOrEqual(0);
  await page.context().close();
});

test('a 360 px el Gerente ve 4 enlaces y «Más», que abre el resto sin desplazamiento horizontal', async ({
  browser,
}) => {
  const page = await openAs(browser, 'gerente', { width: 360, height: 740 });
  const bar = page.getByRole('navigation', { name: 'Principal' }).last();

  await expect(bar.getByRole('link')).toHaveCount(4);
  const more = bar.getByRole('button', { name: 'Más' });
  expect((await more.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await more.click();
  await expect(bar.getByRole('link', { name: 'Configuración' })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Imágenes' })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.context().close();
});

import { expect, test, type Locator, type Page } from '@playwright/test';
import { formatPhone } from '../src/lib/phone';
import { unique } from './support/session';
import { heldChat, openAs } from './support/simulator';

test('AC Open a customer — se busca por WhatsApp, se abre su ficha y «Ver chat» lleva a su caso', async ({
  browser,
}) => {
  const { simulator, phone } = await heldChat(browser, unique('Clienta Buscada'));
  const page = await openAs(browser, 'atencion', '/clientas');

  await page.getByLabel('Nombre o WhatsApp').fill(phone.slice(-8));
  await page
    .getByRole('button')
    .filter({ hasText: formatPhone(phone) })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Ficha de la clienta' });
  await sheet.getByRole('link', { name: 'Ver chat' }).click();

  await expect(page).toHaveURL(/\/casos\?caso=/);
  await expect(page.getByRole('dialog', { name: 'Detalle del caso' })).toBeVisible();
  await simulator.context().close();
  await page.context().close();
});

test('AC No results — un texto sin coincidencias dice «No hay clientas con ese nombre o WhatsApp»', async ({
  browser,
}) => {
  const page = await openAs(browser, 'atencion', '/clientas');

  await page.getByLabel('Nombre o WhatsApp').fill('zzzzzz-sin-nadie');

  await expect(page.getByText('No hay clientas con ese nombre o WhatsApp')).toBeVisible();
  await page.context().close();
});

// Busca a la clienta por su WhatsApp y abre su ficha.
async function openSheet(page: Page, phone: string): Promise<Locator> {
  await page.getByLabel('Nombre o WhatsApp').fill(phone.slice(-8));
  // La búsqueda se aplica 300 ms después de la última tecla y entonces pasa a la dirección: antes de eso la fila
  // puede verse en la lista sin filtrar, y abrirla dejaría una dirección sin `q`.
  await expect(page).toHaveURL(new RegExp(`[?&]q=${phone.slice(-8)}`));
  await page
    .getByRole('button')
    .filter({ hasText: formatPhone(phone) })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Ficha de la clienta' });
  await expect(sheet).toBeVisible();
  return sheet;
}

test('AO Open from the customer — el pedido de la ficha abre su página y «‹ Clientas» vuelve a la misma ficha', async ({
  browser,
}) => {
  const { simulator, phone, order } = await heldChat(browser, unique('Clienta Pedido'));
  const page = await openAs(browser, 'atencion', '/clientas');
  const sheet = await openSheet(page, phone);
  const before = new URL(page.url());
  expect(before.searchParams.get('ficha')).not.toBeNull();

  await sheet.locator(`a[href="/pedidos/${order.id}"]`).click();
  await expect(page).toHaveURL(`/pedidos/${order.id}`);
  await page.getByRole('link', { name: '‹ Clientas', exact: true }).click();

  await expect(page).toHaveURL(before.pathname + before.search);
  await expect(page.getByRole('dialog', { name: 'Ficha de la clienta' })).toBeVisible();
  await expect(page.getByLabel('Nombre o WhatsApp')).toHaveValue(phone.slice(-8));
  await simulator.context().close();
  await page.context().close();
});

test('AO Customer no longer on that page — una ficha que ya no está en la lista se quita sin error', async ({
  browser,
}) => {
  const page = await openAs(browser, 'atencion', '/clientas?ficha=00000000-0000-4000-8000-000000000000');

  await expect(page.getByRole('dialog', { name: 'Ficha de la clienta' })).toHaveCount(0);
  await expect(page).not.toHaveURL(/ficha=/);
  await page.context().close();
});

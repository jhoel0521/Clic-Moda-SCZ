import { expect, test } from '@playwright/test';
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

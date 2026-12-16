import { expect, test } from '@playwright/test';
import { openAs } from './support/simulator';

test('AT Edit from the screen — el Gerente guarda «Horarios», dice «Guardado» y el texto pasa a «del negocio»', async ({
  browser,
}) => {
  const page = await openAs(browser, 'gerente', '/agente');
  const field = page.getByLabel('Horarios');
  const form = page.locator('form', { has: field });

  const body = `Lunes a sábado de 10 a 19 (${Date.now()})`;
  await field.fill(body);
  await form.getByRole('button', { name: 'Guardar' }).click();

  await expect(form.getByText('Guardado')).toBeVisible();
  await expect(form.getByText(/Texto del negocio/)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Horarios')).toHaveValue(body);
  // Se deja el texto genérico: los tres tamaños comparten la base.
  await form.getByRole('button', { name: 'Volver al genérico' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Volver al genérico' }).click();
  await expect(form.getByText(/Texto genérico/)).toBeVisible();
  await page.context().close();
});

test('AT Back to generic — «Volver al genérico» pide confirmar y deja el texto genérico', async ({ browser }) => {
  const page = await openAs(browser, 'gerente', '/agente');
  const field = page.getByLabel('Pagos');
  const form = page.locator('form', { has: field });
  await field.fill(`Pagamos solo con QR (${Date.now()})`);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form.getByText('Guardado')).toBeVisible();

  await form.getByRole('button', { name: 'Volver al genérico' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Volver al genérico' }).click();

  await expect(form.getByText(/Texto genérico/)).toBeVisible();
  await page.context().close();
});

test('AT Attention cannot edit — Atención no ve «Agente» y /agente la devuelve al inicio', async ({ browser }) => {
  const page = await openAs(browser, 'atencion', '/agente');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Agente' })).toHaveCount(0);
  await page.context().close();
});

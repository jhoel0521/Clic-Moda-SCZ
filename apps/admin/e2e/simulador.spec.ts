import { expect, test, type Browser, type Page } from '@playwright/test';
import { formatPhone } from '../src/lib/phone';
import { solidPng } from './support/png';
import { AUTH, uniquePhone, type Role } from './support/session';

const FIXED = 'Te atiende una persona del equipo en unos minutos';
const REPLY_MS = 5000;

async function openAs(browser: Browser, role: Role, viewport?: { width: number; height: number }): Promise<Page> {
  const page = await (await browser.newContext({ storageState: AUTH[role], viewport })).newPage();
  await page.goto('/simulador');
  await page.waitForLoadState('networkidle'); // la isla de React ya está activa
  return page;
}

// Crea el chat de un teléfono nuevo y deja abierta su vista.
async function openChat(page: Page, name = 'Ana'): Promise<string> {
  const phone = uniquePhone();
  await page.getByLabel('WhatsApp de la clienta').fill(phone);
  await page.getByLabel('Nombre (opcional)').fill(name);
  await page.getByRole('button', { name: 'Crear chat' }).click();
  await expect(page.getByRole('heading', { name: `${name} · ${formatPhone(phone)}` })).toBeVisible();
  return phone;
}

async function writeAsCustomer(page: Page, text: string): Promise<void> {
  await page.getByLabel('Mensaje de la clienta').fill(text);
  await page.getByRole('button', { name: 'Enviar como clienta' }).click();
}

const messages = (page: Page) => page.getByRole('list', { name: 'Mensajes del chat' });
const bar = (page: Page) => page.getByRole('navigation', { name: 'Principal' }).last();

test('SIM Customer writes and the system answers — «Hola» de «Clienta» y la respuesta en 5 s o menos', async ({
  browser,
}) => {
  const page = await openAs(browser, 'gerente');
  await openChat(page);

  await writeAsCustomer(page, 'Hola');

  await expect(messages(page).getByText('Hola, ¿en qué te puedo ayudar?')).toBeVisible({ timeout: REPLY_MS });
  const own = messages(page).getByRole('listitem').filter({ hasText: 'Hola' });
  await expect(own.getByText('Clienta')).toBeVisible();
  await expect(page.getByLabel('Mensaje de la clienta')).toBeFocused();
  await page.context().close();
});

test('SIM Attach a receipt — «Ver adjunto», espera a una persona por el adjunto y llega la respuesta fija', async ({
  browser,
}) => {
  const page = await openAs(browser, 'gerente');
  await openChat(page);
  const file = { name: 'comprobante.png', mimeType: 'image/png', buffer: solidPng(16, 16, [200, 80, 120]) };

  await page.getByLabel('Adjuntar archivo').setInputFiles(file);
  await page.getByRole('button', { name: 'Enviar como clienta' }).click();

  await expect(messages(page).getByRole('link', { name: 'Ver adjunto' })).toBeVisible({ timeout: REPLY_MS });
  await expect(page.getByText('Espera a una persona: Mandó un adjunto').first()).toBeVisible({ timeout: REPLY_MS });
  await expect(messages(page).getByText(FIXED)).toBeVisible({ timeout: REPLY_MS });
  await page.context().close();
});

test('SIM Write as a person — el mensaje sale de «Persona» y el chat pasa a «Persona atendiendo»', async ({
  browser,
}) => {
  const page = await openAs(browser, 'gerente');
  await openChat(page);
  await writeAsCustomer(page, 'Quiero hablar con una persona');
  await expect(messages(page).getByText(FIXED)).toBeVisible({ timeout: REPLY_MS });

  await page.getByLabel('Mensaje de la persona').fill('Hola Ana, te ayudo yo');
  await page.getByRole('button', { name: 'Enviar como persona' }).click();

  const sent = messages(page).getByRole('listitem').filter({ hasText: 'Hola Ana, te ayudo yo' });
  await expect(sent.getByText('Persona')).toBeVisible();
  await expect(page.getByText('Persona atendiendo').first()).toBeVisible({ timeout: REPLY_MS });
  await page.context().close();
});

test('SIM Return the chat — vuelve a «Agente atendiendo» y el siguiente mensaje recibe respuesta del sistema', async ({
  browser,
}) => {
  const page = await openAs(browser, 'gerente');
  await openChat(page);
  await writeAsCustomer(page, 'Quiero hablar con una persona');
  await expect(messages(page).getByText(FIXED)).toBeVisible({ timeout: REPLY_MS });

  await page.getByRole('button', { name: 'Devolver al agente' }).click();
  await expect(page.getByText('Agente atendiendo').first()).toBeVisible();
  await writeAsCustomer(page, 'Gracias');

  await expect(messages(page).getByText(FIXED)).toHaveCount(2, { timeout: REPLY_MS });
  await page.context().close();
});

test('SIM Attention opens the simulator — Atención vuelve al inicio y no ve «Simulador»', async ({ browser }) => {
  const page = await openAs(browser, 'atencion');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Simulador' })).toHaveCount(0);
  await page.context().close();
});

test('SIM Manager menu on a phone — 4 enlaces y «Más», con «Simulador» dentro de «Más»', async ({ browser }) => {
  const page = await openAs(browser, 'gerente', { width: 360, height: 740 });

  await expect(bar(page).getByRole('link')).toHaveCount(4);
  await expect(bar(page).getByRole('link', { name: 'Simulador' })).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Más' }).click();
  await expect(bar(page).getByRole('link', { name: 'Simulador' })).toBeVisible();
  await page.context().close();
});

// Todo control de la pantalla mide 44 × 44 px o más.
async function smallControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const controls = document.querySelectorAll('main button, main input, main textarea, main select, main a');
    return [...controls]
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.width < 44 || box.height < 44))
      .map(
        ({ el, box }) =>
          `${el.tagName} ${el.textContent?.trim() || el.getAttribute('aria-label')} ${box.width}x${box.height}`
      );
  });
}

test('SIM Simulator at 360 px — sin desplazamiento horizontal y ningún control menor de 44 × 44 px', async ({
  browser,
}) => {
  const page = await openAs(browser, 'gerente', { width: 360, height: 740 });
  await openChat(page);
  await writeAsCustomer(page, 'Quiero hablar con una persona');
  await expect(messages(page).getByText(FIXED)).toBeVisible({ timeout: REPLY_MS });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  expect(overflow).toBeLessThanOrEqual(0);
  expect(await smallControls(page)).toEqual([]);
  await page.context().close();
});

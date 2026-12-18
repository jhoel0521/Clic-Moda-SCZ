import { expect, test, type Page } from '@playwright/test';
import { sql } from './support/db';
import { unique } from './support/session';
import { FAKE_AUDIO, heldChat, openAs, tonesHeard, waitingChat } from './support/simulator';

const CARD_MS = 5000;

// En el teléfono las columnas son pestañas; en escritorio están todas a la vista.
async function showColumn(page: Page, name: RegExp): Promise<void> {
  const tab = page.getByRole('tab', { name });
  if (await tab.isVisible()) await tab.click();
}

const card = (page: Page, name: string) =>
  page.locator('article', { has: page.getByRole('heading', { level: 3, name }) });

test('CB Attachment in the simulator — el chat aparece como tarjeta en «Esperan» en 5 s o menos', async ({
  browser,
}) => {
  const name = unique('Ana Adjunto');
  const simulator = await waitingChat(browser, name);
  const board = await openAs(browser, 'atencion', '/casos');

  await expect(card(board, name)).toBeVisible({ timeout: CARD_MS });
  await expect(card(board, name).getByText('Sin tomar')).toBeVisible();
  await simulator.context().close();
  await board.context().close();
});

test('CB Reply reaches the simulator — «Tomar», «Responder» y el mensaje sale de «Persona» en el simulador', async ({
  browser,
}) => {
  const name = unique('Ana Responde');
  const simulator = await waitingChat(browser, name);
  const board = await openAs(browser, 'atencion', '/casos');
  await card(board, name)
    .getByRole('button', { name: /^Tomar/ })
    .click({ timeout: CARD_MS * 2 });

  await card(board, name)
    .getByRole('button', { name: /^Abrir/ })
    .click();
  const detail = board.getByRole('dialog', { name: 'Detalle del caso' });
  await detail.getByLabel('Responder').fill('Hola, ya te ayudo');
  await detail.getByRole('button', { name: 'Enviar' }).click();

  const list = simulator.getByRole('list', { name: 'Mensajes del chat' });
  await expect(list.getByText('Hola, ya te ayudo')).toBeVisible({ timeout: CARD_MS });
  await simulator.context().close();
  await board.context().close();
});

test('CH Take a case with a held order — la tarjeta dice cuándo vence y «Tomar» lo deja con quien lo tomó', async ({
  browser,
}) => {
  const name = unique('Ana Apartada');
  const { simulator, order } = await heldChat(browser, name);
  const board = await openAs(browser, 'atencion', '/casos');
  await showColumn(board, /Apartados/);
  const held = card(board, name);

  await expect(held.getByText(order.code)).toBeVisible({ timeout: CARD_MS });
  await expect(held.getByText(/^Vence /)).toBeVisible();
  await held.getByRole('button', { name: /^Tomar/ }).click();

  await expect(held.getByText(/^Tomado por /)).toBeVisible({ timeout: CARD_MS });
  await simulator.context().close();
  await board.context().close();
});

test('CB Alert on another screen — pasados 5 minutos suena un tono en «Pedidos» y ya no suena al pasar a «Casos»', async ({
  browser,
}) => {
  const name = unique('Ana Aviso');
  // Los chats que dejaron otros recorridos ya pasarían de 5 minutos y sonarían antes: se cierran para partir limpios.
  sql("UPDATE conversations SET state = 'CLOSED' WHERE state = 'WAITING_PERSON'");
  const simulator = await waitingChat(browser, name);
  const context = await browser.newContext({ storageState: 'e2e/.auth/atencion.json' });
  await context.addInitScript(FAKE_AUDIO);
  const page = await context.newPage();
  await page.goto('/pedidos');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => localStorage.setItem('clic.alert-sound', 'on'));
  await page.reload();
  await page.waitForLoadState('networkidle'); // la isla de React ya escucha el primer gesto
  await page.keyboard.press('Shift'); // el gesto que deja sonar el audio (sin tocar nada de la pantalla)
  sql("UPDATE conversations SET state_since = now() - interval '4 minutes 57 seconds' WHERE state = 'WAITING_PERSON'");

  await expect(page.getByText(/sin tomar/).first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => tonesHeard(page)).toBe(1);
  await page.getByRole('link', { name: 'Ver casos' }).click();
  await page.waitForTimeout(4000);

  expect(await tonesHeard(page)).toBe(1);
  await simulator.context().close();
  await context.close();
});

test('CB Board at 360 px — sin desplazamiento horizontal y con los controles de 44 px o más', async ({ browser }) => {
  const name = unique('Ana Tel');
  const simulator = await waitingChat(browser, name);
  const board = await openAs(browser, 'atencion', '/casos', { width: 360, height: 740 });
  await expect(card(board, name)).toBeVisible({ timeout: CARD_MS });

  const overflow = await board.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const button of await card(board, name).getByRole('button').all()) {
    expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await simulator.context().close();
  await board.context().close();
});

test('CB Two taps at 360 px — «Confirmar pago» pide confirmar, «Volver» no cambia nada y aceptar confirma el pago', async ({
  browser,
}) => {
  const name = unique('Ana Dos Toques');
  const { simulator, order } = await heldChat(browser, name);
  const board = await openAs(browser, 'gerente', '/casos', { width: 360, height: 740 });
  await showColumn(board, /Apartados/);
  const held = card(board, name);
  const open = () => held.getByRole('button', { name: `Confirmar pago de ${order.code}` }).click({ timeout: CARD_MS });

  await open();
  const dialog = board.getByRole('dialog', { name: /Confirmar el pago/ });
  await dialog.getByRole('button', { name: 'Volver' }).click();
  await expect(dialog).toBeHidden();
  await open();
  await dialog.getByRole('button', { name: 'Confirmar pago' }).click();

  await expect(board.getByText(`Pago confirmado: ${order.code}`)).toBeVisible({ timeout: CARD_MS });
  await simulator.context().close();
  await board.context().close();
});

const PHONE = { width: 360, height: 740 };

// Los enlaces del menú de abajo, en el orden en que se ven.
const bottomLinks = (page: Page) => page.locator('[data-bottom-nav] > ul > li > a');

for (const role of ['atencion', 'gerente'] as const) {
  test(`CB Menu by role — ${role} ve «Casos», «Pedidos», «Despacho» e «Inventario» y «Clientas» en «Más»`, async ({
    browser,
  }) => {
    const page = await openAs(browser, role, '/', PHONE);

    await expect(bottomLinks(page)).toHaveText(['Casos', 'Pedidos', 'Despacho', 'Inventario']);
    await page.locator('[data-bottom-nav]').getByRole('button', { name: 'Más' }).click();
    await expect(page.locator('#menu-mas').getByRole('link', { name: 'Clientas' })).toBeVisible();
    await page.context().close();
  });
}

test('CB Menu by role — Despacho ve sus 5 enlaces, sin «Casos», sin «Clientas» y sin «Más»', async ({ browser }) => {
  const page = await openAs(browser, 'despacho', '/', PHONE);

  await expect(bottomLinks(page)).toHaveText(['Inicio', 'Despacho', 'Pedidos', 'Inventario', 'Categorías']);
  await expect(page.locator('[data-bottom-nav]').getByRole('button', { name: 'Más' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Casos' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Clientas' })).toHaveCount(0);
  await page.context().close();
});

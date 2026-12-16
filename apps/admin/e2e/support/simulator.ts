import { expect, type Browser, type Page } from '@playwright/test';
import { formatPhone } from '../../src/lib/phone';
import { asRole, AUTH, createProduct, createWebOrder, receiveStock, unique, uniquePhone, type Role } from './session';

// Abre una pantalla del panel con la sesión de un rol; la isla de React ya está activa al volver.
export async function openAs(
  browser: Browser,
  role: Role,
  path: string,
  viewport?: { width: number; height: number }
): Promise<Page> {
  const page = await (await browser.newContext({ storageState: AUTH[role], viewport })).newPage();
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  return page;
}

// Crea en el simulador el chat de un teléfono nuevo y deja abierta su vista.
export async function createChat(page: Page, name: string): Promise<string> {
  const phone = uniquePhone();
  await page.getByLabel('WhatsApp de la clienta').fill(phone);
  await page.getByLabel('Nombre (opcional)').fill(name);
  await page.getByRole('button', { name: 'Crear chat' }).click();
  await expect(page.getByRole('heading', { name: `${name} · ${formatPhone(phone)}` })).toBeVisible();
  return phone;
}

export async function writeAsCustomer(page: Page, text: string): Promise<void> {
  await page.getByLabel('Mensaje de la clienta').fill(text);
  await page.getByRole('button', { name: 'Enviar como clienta' }).click();
}

// Un chat nuevo que pidió a una persona; devuelve el nombre para buscar su tarjeta en «Casos».
export async function waitingChat(browser: Browser, name: string): Promise<Page> {
  const simulator = await openAs(browser, 'gerente', '/simulador');
  await createChat(simulator, name);
  await writeAsCustomer(simulator, 'Quiero hablar con una persona');
  return simulator;
}

export const tonesHeard = (page: Page): Promise<number> =>
  page.evaluate(() => Number(sessionStorage.getItem('tones') ?? 0));

// Cuenta cuántos tonos suenan: sustituye `AudioContext` por uno falso que siempre está «running».
export const FAKE_AUDIO = `
  // Los tonos se cuentan en sessionStorage: sobreviven al cambio de pantalla (otra carga de la página).
  const bump = () => sessionStorage.setItem('tones', String(Number(sessionStorage.getItem('tones') ?? 0) + 1));
  window.AudioContext = class {
    state = 'running'; currentTime = 0; destination = {};
    resume() { return Promise.resolve(); }
    createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect(next) { return next; } }; }
    createOscillator() { return { frequency: {}, connect(next) { return next; }, start() { bump(); }, stop() {} }; }
  };`;

// Un chat del simulador con un pedido web apartado a nombre del mismo WhatsApp (producto con stock creado por la API).
// El simulador solo crea el chat con el primer mensaje, y el agente guionado lo deriva a una persona: se devuelve
// al agente para que la tarjeta quede en «Apartados» y no en «Esperan».
export async function heldChat(browser: Browser, name: string) {
  const api = await asRole('gerente');
  const product = await createProduct(api, unique('Bota apartada'));
  await receiveStock(api, product.variantId, 3);
  const simulator = await openAs(browser, 'gerente', '/simulador');
  const phone = await createChat(simulator, name);
  const order = await createWebOrder(product.sku, phone);
  await writeAsCustomer(simulator, 'Ya voy a pagar');
  await simulator.getByRole('button', { name: 'Devolver al agente' }).click();
  await expect(simulator.getByText('Agente atendiendo').first()).toBeVisible();
  await api.dispose();
  return { simulator, order, phone };
}

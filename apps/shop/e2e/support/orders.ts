import { randomInt, randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

// Lo que hace una clienta en la tienda con un pedido, y lo que hace el equipo con la API del panel
// (`managerApi()` de catalog.ts) para llevarlo de un estado al siguiente.
// Ojo con los límites por IP de la API (20 pedidos y 20 carritos cada 10 minutos): cada flujo hace pocos pedidos.

// Un WhatsApp boliviano ficticio distinto en cada llamada: 7 seguido de 7 dígitos al azar, con ceros a la izquierda.
// Hace falta porque la API deja apartar solo 2 pares a la vez por número: con un número fijo, las pruebas
// que corren juntas chocan entre sí.
function fakeWhatsapp(): string {
  return `7${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
}

// El enlace al primer modelo de una categoría ya sembrada.
export async function productPathIn(page: Page, categorySlug: string): Promise<string> {
  await page.goto(`/catalogo?categoria=${categorySlug}`);
  return (await page.locator('.masonry-grid h3 a').first().getAttribute('href')) ?? '';
}

// Pide un pedido de recojo por la tienda, como una clienta sin cuenta, y devuelve la dirección de su página
// (`/pedido/<código de enlace>`).
export async function placeOrder(page: Page, productPath: string): Promise<string> {
  await page.goto(productPath);
  await page.getByRole('button', { name: 'Agregar al carrito' }).first().click();
  await page.getByLabel('Tu nombre').fill('Clienta de prueba');
  await page.getByLabel('Tu WhatsApp').fill(fakeWhatsapp());
  await page.getByLabel('Recojo en el showroom').check();
  await page.getByRole('button', { name: /Confirmar/ }).click();
  await expect(page).toHaveURL(/\/pedido\//);
  return new URL(page.url()).pathname;
}

// La dirección trae el código de enlace; el id que pide la API del panel está en la cookie de pedidos recordados
// (`<id>~<segundos>` separados por punto, el más nuevo primero).
export async function orderIdOf(page: Page): Promise<string> {
  const cookie = (await page.context().cookies()).find((item) => item.name === 'ultimo_pedido');
  return (cookie?.value ?? '').split('.')[0]?.split('~')[0] ?? '';
}

// El equipo avanza el pedido más nuevo del navegador: `confirm-payment`, `prepared`, `sent`, `delivered`, `cancel`.
export async function advance(api: APIRequestContext, page: Page, action: string): Promise<void> {
  const id = await orderIdOf(page);
  const response = await api.post(`/orders/${id}/${action}`, { data: {} });
  expect(response.ok(), `${action} del pedido`).toBe(true);
}

export type Mode = 'PICKUP' | 'DELIVERY' | 'TERMINAL';

// Los datos que cada modalidad pide (D5): la dirección a domicilio, y la ciudad y quien recibe por terminal.
const MODE_DATA: Record<Mode, Record<string, string>> = {
  PICKUP: {},
  DELIVERY: { address: 'Calle de prueba 123, zona norte' },
  TERMINAL: { city: 'Cochabamba', recipientName: 'Persona de prueba' },
};

// El equipo cambia la modalidad de entrega del pedido, con lo que esa modalidad exige.
export async function setDeliveryMode(
  api: APIRequestContext,
  page: Page,
  deliveryMode: Mode
): Promise<void> {
  const data = { deliveryMode, ...MODE_DATA[deliveryMode] };
  const response = await api.put(`/orders/${await orderIdOf(page)}/delivery`, { data });
  expect(response.ok(), 'cambio de modalidad').toBe(true);
}

// El equipo anota la guía del envío (`PUT /orders/:id/tracking`); la tienda no debe mostrarla.
export async function setTracking(
  api: APIRequestContext,
  page: Page,
  tracking: string
): Promise<void> {
  const response = await api.put(`/orders/${await orderIdOf(page)}/tracking`, {
    data: { tracking },
  });
  expect(response.ok(), 'guía del envío').toBe(true);
}

// El equipo marca que el pedido salió (`POST /orders/:id/sent`).
export const markSent = (api: APIRequestContext, page: Page): Promise<void> =>
  advance(api, page, 'sent');

// La hora del paso `from` del pedido, tal como la devuelve la API, que es lo que pide «volver un paso» en `at`.
async function stepTime(api: APIRequestContext, id: string, from: string): Promise<string> {
  const response = await api.get(`/orders/${id}`);
  expect(response.ok(), 'lectura del pedido').toBe(true);
  const order = (await response.json()) as Record<string, string | null>;
  const field = { PREPARED: 'preparedAt', SENT: 'sentAt', DELIVERED: 'deliveredAt' }[from] ?? '';
  return order[field] ?? '';
}

// El equipo vuelve un paso desde `from` (`POST /orders/:id/step-back` con `{ from, at }`).
export async function stepBack(
  api: APIRequestContext,
  page: Page,
  from: 'PREPARED' | 'SENT' | 'DELIVERED'
): Promise<void> {
  const id = await orderIdOf(page);
  const data = { from, at: await stepTime(api, id, from) };
  const response = await api.post(`/orders/${id}/step-back`, { data });
  expect(response.ok(), `volver desde ${from}`).toBe(true);
}

// El equipo cierra el pedido con devolución (`POST /orders/:id/return`); desde `SENT` no vuelve ningún par al showroom.
export async function returnOrder(
  api: APIRequestContext,
  page: Page,
  reason: 'PAIR_MISSING' | 'PAIR_DAMAGED' | 'NOT_DELIVERED' | 'CUSTOMER_DECLINED' = 'NOT_DELIVERED'
): Promise<void> {
  const data = { reason, restockLines: [] };
  const response = await api.post(`/orders/${await orderIdOf(page)}/return`, { data });
  expect(response.ok(), 'cierre con devolución').toBe(true);
}

// El equipo registra la devolución `no` del pedido (`POST /orders/:id/refunds/:no/done`) por el monto que se debía,
// por QR: la API pide el monto y una `key`, así que primero lee el pedido para saber cuánto era.
export async function settleRefund(api: APIRequestContext, page: Page, no = 1): Promise<void> {
  const id = await orderIdOf(page);
  const read = await api.get(`/orders/${id}`);
  expect(read.ok(), 'lectura del pedido').toBe(true);
  const order = (await read.json()) as { refunds: { no: number; amountCents: number }[] };
  const refund = order.refunds.find((item) => item.no === no);
  const data = { amountCents: refund?.amountCents, method: 'QR', key: randomUUID() };
  const response = await api.post(`/orders/${id}/refunds/${no}/done`, { data });
  expect(response.ok(), 'registro de la devolución').toBe(true);
}

export interface Credentials {
  email: string;
  password: string;
}

const PASSWORD = 'ClaveSegura-2026';

// Crea una cuenta con un correo nuevo en el navegador de `page`; al terminar, la tienda reclama sus pedidos.
// Devuelve el correo y la contraseña, para entrar con ellos desde otro navegador.
export async function createAccount(page: Page): Promise<Credentials> {
  const email = `medida-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@shop-e2e.local`;
  await page.goto('/cuenta/crear');
  await page.getByLabel('Tu correo').fill(email);
  await page.getByLabel('Tu contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).not.toHaveURL(/\/cuenta\/crear/);
  return { email, password: PASSWORD };
}

// Entra con una cuenta que ya existe, en el navegador de `page`.
export async function signIn(page: Page, { email, password }: Credentials): Promise<void> {
  await page.goto('/cuenta/entrar');
  await page.getByLabel('Tu correo').fill(email);
  await page.getByLabel('Tu contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).not.toHaveURL(/\/cuenta\/entrar/);
}

// Completa el perfil de la cuenta recién creada: `/cuenta/pedidos` manda a `/cuenta/perfil` mientras no tenga
// nombre y WhatsApp. Guardar sin `volver` lleva a `/cuenta`, así que basta con salir de `/cuenta/perfil`.
export async function completeProfile(page: Page): Promise<void> {
  await page.goto('/cuenta/perfil');
  await page.getByLabel('Tu nombre').fill('Clienta de prueba');
  await page.getByLabel('Tu WhatsApp').fill(fakeWhatsapp());
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page).not.toHaveURL(/\/cuenta\/perfil/);
}

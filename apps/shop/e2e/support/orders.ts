import { randomInt } from 'node:crypto';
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

// El equipo avanza el pedido más nuevo del navegador: `confirm-payment`, `prepared`, `delivered`, `cancel`.
export async function advance(api: APIRequestContext, page: Page, action: string): Promise<void> {
  const id = await orderIdOf(page);
  const response = await api.post(`/orders/${id}/${action}`, { data: {} });
  expect(response.ok(), `${action} del pedido`).toBe(true);
}

// El equipo cambia la modalidad de entrega del pedido (la dirección solo hace falta a domicilio).
export async function setDeliveryMode(
  api: APIRequestContext,
  page: Page,
  deliveryMode: 'PICKUP' | 'DELIVERY'
): Promise<void> {
  const data = { deliveryMode, address: 'Calle de prueba 123, zona norte' };
  const response = await api.put(`/orders/${await orderIdOf(page)}/delivery`, { data });
  expect(response.ok(), 'cambio de modalidad').toBe(true);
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

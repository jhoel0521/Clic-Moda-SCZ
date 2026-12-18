import { randomUUID } from 'node:crypto';
import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test';

export const PASSWORD = 'FlowsTestPassword1';
export const ADMIN = 'http://localhost:10019';
export const AUTH = {
  gerente: 'e2e/.auth/gerente.json',
  despacho: 'e2e/.auth/despacho.json',
  atencion: 'e2e/.auth/atencion.json',
} as const;

export type Role = keyof typeof AUTH;

// Nombre único dentro de la corrida (la base de flujos se recrea limpia en cada corrida).
export const unique = (prefix: string): string => `${prefix} ${Date.now().toString(36)}`;

// Cliente HTTP ya autenticado (cookie del rol) contra el panel, para preparar datos sin pasar por la pantalla.
export const asRole = (role: Role): Promise<APIRequestContext> =>
  playwrightRequest.newContext({ baseURL: ADMIN, storageState: AUTH[role] });

export interface CreatedProduct {
  categoryName: string;
  sku: string;
  variantId: string;
}

export async function createProduct(api: APIRequestContext, name: string): Promise<CreatedProduct> {
  const categoryName = `Cat ${name}`;
  const category = await (await api.post('/api/catalog/categories', { data: { name: categoryName } })).json();
  // SKU escrito y único: el generado («BOT-38-NEG», «SAN-38-NEG»…) solo tiene 50 sufijos por nombre.
  const variants = [{ sku: `E2E-${randomUUID().slice(0, 13)}`, size: '38', color: 'Negro', price: '250.00' }];
  const response = await api.post('/api/catalog/products', { data: { categoryId: category.id, name, variants } });
  const [first] = (await response.json()).variants;
  return { categoryName, sku: first.sku, variantId: first.id };
}

// Teléfono boliviano al azar: los tres proyectos comparten base y un teléfono repetido llegaría al tope de pares.
export const uniquePhone = (): string =>
  `+5917${Math.floor(Math.random() * 1e7)
    .toString()
    .padStart(7, '0')}`;

// Ingresa stock por la cola real del inventario y espera a que el comando se aplique.
export async function receiveStock(api: APIRequestContext, variantId: string, units: number): Promise<void> {
  const headers = { 'Idempotency-Key': randomUUID() };
  const data = { variantId, type: 'RECEIVE', units, reason: 'Ingreso de prueba' };
  const { id } = await (await api.post('/api/inventory/commands', { data, headers })).json();
  await expect
    .poll(async () => (await (await api.get(`/api/inventory/commands/${id}`)).json()).status, { timeout: 15_000 })
    .not.toBe('PENDING');
}

const FLOWS_API = 'http://localhost:10018';

// Crea un pedido web directo en la API de flujos (el proxy del panel no reenvía `public/orders`) y devuelve su id.
export async function createWebOrder(
  sku: string,
  phone: string,
  deliveryMode: 'PICKUP' | 'DELIVERY' = 'PICKUP'
): Promise<{ id: string; code: string }> {
  const api = await playwrightRequest.newContext({ baseURL: FLOWS_API });
  const body = { customer: { phone, name: 'Ana Flujo' }, lines: [{ sku, units: 1 }], deliveryMode };
  const response = await api.post('/public/orders', { data: body, headers: { 'Idempotency-Key': randomUUID() } });
  const order = await response.json();
  await api.dispose();
  return order;
}

// Correo y WhatsApp nuevos en cada llamada: los tres proyectos comparten base y ambos son únicos.
export const uniqueCustomer = (): { email: string; phone: string } => ({
  email: `cuenta-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)
    .toString()
    .padStart(4, '0')}@flows.local`,
  phone: uniquePhone(),
});

export interface CreatedCustomer {
  email: string;
  phone: string;
  name: string;
}

// Crea la cuenta directo en la API de flujos (el proxy del panel no reenvía `customer/*`) y le pone nombre y WhatsApp.
export async function createCustomerAccount(input: CreatedCustomer): Promise<{ id: string }> {
  const api = await playwrightRequest.newContext({ baseURL: FLOWS_API });
  const signup = await api.post('/customer/auth/signup', { data: { email: input.email, password: PASSWORD } });
  expect(signup.status()).toBe(201);
  const cookie = /clic_customer_sid=[^;]+/.exec(signup.headers()['set-cookie'] ?? '')?.[0] ?? '';
  const profile = await api.patch('/customer/me', {
    data: { name: input.name, phone: input.phone },
    headers: { cookie },
  });
  expect(profile.status()).toBe(200);
  const account = await profile.json();
  await api.dispose();
  return account;
}

export type StorageState = Awaited<ReturnType<APIRequestContext['storageState']>>;

// Entra por la ruta real del panel con una persona que NO está en `AUTH` y devuelve su cookie. Cada llamada es una
// entrada nueva (una sesión más en la API): la API limita 5 por correo cada 15 minutos.
export async function loginAs(email: string): Promise<StorageState> {
  const api = await playwrightRequest.newContext({ baseURL: ADMIN });
  const response = await api.post('/api/login', { data: { email, password: PASSWORD } });
  expect(response.ok()).toBe(true);
  const state = await api.storageState();
  await api.dispose();
  return state;
}

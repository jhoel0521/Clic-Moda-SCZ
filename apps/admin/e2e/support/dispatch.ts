import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { sql } from './db';
import { asRole, createWebOrder, receiveStock, uniquePhone } from './session';

// Datos para el tablero «Despacho» y la página del pedido. Los tres proyectos corren en serie y comparten la base:
// ninguna prueba puede suponer el tablero vacío. Quien necesita una cantidad exacta llama primero a
// `closeOpenOrders()` (lo hace `seedBoard`). Todo se prepara por la API, no por la pantalla.

export type Mode = 'PICKUP' | 'DELIVERY' | 'TERMINAL';
export type Advance = 'prepared' | 'sent' | 'delivered';

export interface Placed {
  id: string;
  code: string;
}

export interface SeedSpec {
  mode: Mode;
  // Hasta qué paso se lleva por la API, en orden: `['prepared']`, `['prepared', 'sent']`…
  steps?: Advance[];
  // Un pedido a domicilio sin dirección de entrega («Falta la dirección»).
  noAddress?: boolean;
  // Un recojo con cita mañana a las 15:00 (hora de La Paz).
  appointment?: boolean;
}

export interface Seeded extends Placed {
  mode: Mode;
  phone: string;
  variantId: string;
  sku: string;
  productName: string;
}

export interface Product {
  name: string;
  sku: string;
  variantId: string;
}

// Cierra con devolución todo pedido pagado y abierto, para que el tablero parta limpio aunque otros recorridos
// dejaran pedidos. Los valores cumplen los `CHECK` de `ExtendOrderDispatch`: motivo y líneas del cierre, y ningún
// problema abierto (un problema solo vale en `PENDING`, `PREPARED` o `SENT`).
const CLOSE_OPEN = `UPDATE orders SET delivery_status = 'RETURNED', returned_at = now(),
  returned_by = gen_random_uuid(), return_reason = 'NOT_DELIVERED', returned_lines = '{}',
  problem_kind = NULL, problem_note = NULL, problem_at = NULL, problem_by = NULL
  WHERE status = 'PAID' AND delivery_status IN ('PENDING','PREPARED','SENT')`;

export function closeOpenOrders(): void {
  sql(CLOSE_OPEN);
}

// Los chats que esperan a una persona hacen aparecer el aviso de casos arriba y le quitan lugar al tablero.
export function clearCaseAlerts(): void {
  sql("UPDATE conversations SET state = 'CLOSED' WHERE state = 'WAITING_PERSON'");
}

// Unidades que hay en el estante para esa variante (el par que vuelve de una devolución las sube).
export const onHand = (variantId: string): number =>
  Number(sql(`SELECT on_hand FROM stock_levels WHERE variant_id = '${variantId}'`)[0]?.[0]);

// ---------------------------------------------------------------------------------------------------------
// Productos

// Marca única dentro de la corrida, también si dos productos nacen en el mismo milisegundo.
const tag = (): string => `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

async function createNamedProduct(api: APIRequestContext, name: string): Promise<Product> {
  const data = { name: `Cat despacho ${tag()}` };
  const category = await (await api.post('/api/catalog/categories', { data })).json();
  // El SKU va escrito: el generado sale de las tres primeras letras del nombre («SAN-38-NEG») y solo tiene 50
  // sufijos libres, que una corrida entera (tres proyectos) agota.
  const variants = [{ sku: `E2E-${tag()}`, size: '38', color: 'Negro', price: '250.00' }];
  const response = await api.post('/api/catalog/products', { data: { categoryId: category.id, name, variants } });
  const [first] = (await response.json()).variants;
  return { name, sku: first.sku, variantId: first.id };
}

// Un modelo con existencias.
export async function seedProduct(units: number, name = `Sandalia despacho ${tag()}`): Promise<Product> {
  const gerente = await asRole('gerente');
  const product = await createNamedProduct(gerente, name);
  await receiveStock(gerente, product.variantId, units);
  await gerente.dispose();
  return product;
}

// Un nombre de 60 letras justas: el tablero lo corta con «…» y la página del pedido lo lee completo.
export function longName(): string {
  const base = `Sandalia ${tag()} de plataforma con tiras largas y suela alta para la fiesta`;
  return base.slice(0, 60).trimEnd();
}

// ---------------------------------------------------------------------------------------------------------
// Pedidos

async function waitStatus(api: APIRequestContext, id: string, status: string): Promise<void> {
  await expect
    .poll(async () => (await (await api.get(`/api/orders/${id}`)).json()).status, { timeout: 20_000 })
    .toBe(status);
}

// Atención confirma el pago y espera a que la venta se asiente (`PAID`).
export async function payOrder(id: string): Promise<void> {
  const api = await asRole('atencion');
  await waitStatus(api, id, 'RESERVED');
  expect((await api.post(`/api/orders/${id}/confirm-payment`)).status()).toBeLessThan(300);
  await waitStatus(api, id, 'PAID');
  await api.dispose();
}

// `PUT /orders/:id/delivery` (D5): ausente no toca el dato y null lo borra.
export async function setDelivery(id: string, body: Record<string, unknown>): Promise<void> {
  const api = await asRole('atencion');
  const response = await api.put(`/api/orders/${id}/delivery`, { data: body });
  expect(response.status(), await response.text()).toBe(200);
  await api.dispose();
}

export async function setNote(id: string, note: string): Promise<void> {
  const api = await asRole('atencion');
  const response = await api.put(`/api/orders/${id}/note`, { data: { note } });
  expect(response.status(), await response.text()).toBe(200);
  await api.dispose();
}

export async function advance(id: string, step: Advance): Promise<void> {
  const api = await asRole('despacho');
  const response = await api.post(`/api/orders/${id}/${step}`);
  expect(response.status(), await response.text()).toBe(200);
  await api.dispose();
}

// Mañana a las 15:00 en La Paz (UTC-4, sin cambio de hora), con su desfase.
export function tomorrowAt15(): string {
  const laPaz = new Date(Date.now() - 4 * 3_600_000 + 86_400_000);
  return `${laPaz.toISOString().slice(0, 10)}T15:00:00-04:00`;
}

// Lo que cada modalidad necesita después de nacer `PICKUP` o `DELIVERY`: la tienda no ofrece la terminal.
function deliveryOf(spec: SeedSpec): Record<string, unknown> | null {
  if (spec.mode === 'TERMINAL') return { deliveryMode: 'TERMINAL', city: 'Cochabamba', recipientName: 'Rosa Flujo' };
  if (spec.mode === 'DELIVERY' && !spec.noAddress) {
    return { deliveryMode: 'DELIVERY', address: 'Calle Sucre 123, Equipetrol' };
  }
  return spec.mode === 'PICKUP' && spec.appointment ? { deliveryMode: 'PICKUP', pickupAt: tomorrowAt15() } : null;
}

const seededOf = (placed: Placed, product: Product, mode: Mode, phone: string): Seeded => ({
  ...{ id: placed.id, code: placed.code, mode, phone },
  ...{ variantId: product.variantId, sku: product.sku, productName: product.name },
});

async function seedOne(product: Product, spec: SeedSpec): Promise<Seeded> {
  const phone = uniquePhone();
  const placed = await createWebOrder(product.sku, phone, spec.mode === 'PICKUP' ? 'PICKUP' : 'DELIVERY');
  await payOrder(placed.id);
  const delivery = deliveryOf(spec);
  if (delivery) await setDelivery(placed.id, delivery);
  for (const step of spec.steps ?? []) await advance(placed.id, step);
  return seededOf(placed, product, spec.mode, phone);
}

// Crea los pedidos pagados uno tras otro (un apartado a la vez: no se acerca al tope de la tienda).
export async function seedOrders(specs: SeedSpec[]): Promise<Seeded[]> {
  const product = await seedProduct(specs.length + 1);
  const seeded: Seeded[] = [];
  for (const spec of specs) seeded.push(await seedOne(product, spec));
  return seeded;
}

// Una lista de pedidos con una posición por cada pedido pedido: se desarma sin que falte ninguno.
export type SeededAll<T extends SeedSpec[]> = { [K in keyof T]: Seeded };

// Tablero limpio y los pedidos pagados que pide la prueba, en el mismo orden.
export async function seedBoard<T extends SeedSpec[]>(specs: [...T]): Promise<SeededAll<T>> {
  closeOpenOrders();
  return (await seedOrders(specs)) as unknown as SeededAll<T>;
}

// Un pedido de Atención (sin tope de pares) con las líneas que se pidan; queda `RESERVED`.
async function placeStaffOrder(lines: { variantId: string; units: number }[]): Promise<Placed> {
  const api = await asRole('atencion');
  const data = { customer: { phone: uniquePhone(), name: 'Ana Flujo' }, lines, deliveryMode: 'DELIVERY' };
  const response = await api.post('/api/orders', { data, headers: { 'Idempotency-Key': randomUUID() } });
  expect(response.status(), await response.text()).toBeLessThan(300);
  const { id, code } = await response.json();
  await api.dispose();
  return { id, code };
}

// Un pedido a domicilio sin dirección con un producto de 60 letras y 3 pares (para los 360 px del tablero).
export async function seedLongOrder(): Promise<Seeded> {
  closeOpenOrders();
  const product = await seedProduct(4, longName());
  const placed = await placeStaffOrder([{ variantId: product.variantId, units: 3 }]);
  await payOrder(placed.id);
  return seededOf(placed, product, 'DELIVERY', '');
}

const LONG_ADDRESS = `${'Barrio Las Palmeras '.repeat(12)}URBANIZACION${'X'.repeat(40)}`;
const LONG_NOTE = `${'Llamar antes de salir. '.repeat(10)}${'Y'.repeat(40)}`;

// Un pedido pagado de 3 líneas (3 modelos), con dirección y nota largas: para la página del pedido a 360 px.
export async function seedBigOrder(): Promise<Placed> {
  closeOpenOrders();
  const products = [await seedProduct(2), await seedProduct(2), await seedProduct(2)];
  const lines = products.map((product) => ({ variantId: product.variantId, units: 1 }));
  const placed = await placeStaffOrder(lines);
  await payOrder(placed.id);
  await setDelivery(placed.id, { deliveryMode: 'DELIVERY', address: LONG_ADDRESS });
  await setNote(placed.id, LONG_NOTE);
  return placed;
}

// Un pedido que sigue apartado (sin pagar), de un recojo: para lo que no se ve en el tablero.
export async function placeHeld(): Promise<Placed & { name: string }> {
  const product = await seedProduct(2);
  const order = await createWebOrder(product.sku, uniquePhone(), 'PICKUP');
  return { id: order.id, code: order.code, name: product.name };
}

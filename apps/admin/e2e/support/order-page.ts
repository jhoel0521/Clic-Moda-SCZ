import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { newPage } from './board';
import { sql } from './db';
import type { Placed } from './dispatch';
import { asRole, type Role } from './session';

// Ayudas para mirar la página de un pedido (`/pedidos/<id>`). Nombres accesibles tal como los pinta el código.

export const bar = (page: Page): Locator => page.locator('[data-action-bar]');
export const barButton = (page: Page): Locator => bar(page).getByRole('button');
export const bottomNav = (page: Page): Locator => page.locator('[data-bottom-nav]');
export const stepsLine = (page: Page): Locator => page.getByRole('region', { name: 'Dónde está el pedido' });
export const deliveryBlock = (page: Page): Locator => page.getByRole('region', { name: 'Entrega', exact: true });
export const topLink = (page: Page, label: string): Locator => page.getByRole('link', { name: label, exact: true });

// Abre la página del pedido y espera a que su código se lea (la isla ya leyó el pedido).
export async function openOrder(
  browser: Browser,
  role: Role,
  order: Placed,
  viewport?: { width: number; height: number }
): Promise<Page> {
  const page = await newPage(browser, role, viewport);
  await page.goto(`/pedidos/${order.id}`);
  await page.waitForLoadState('networkidle'); // la isla de React ya está activa
  await expect(page.locator('[data-order-title]')).toHaveText(order.code);
  return page;
}

// Cambia la cita del recojo con los dos desplegables del panel: día y hora.
export async function chooseAppointment(page: Page, day: string, time: string): Promise<void> {
  const block = deliveryBlock(page);
  await block.getByRole('button', { name: 'Cambiar', exact: true }).click();
  await block.getByRole('combobox', { name: 'Día' }).click();
  await page.getByRole('option', { name: day, exact: true }).click();
  await block.getByRole('combobox', { name: 'Hora' }).click();
  await page.getByRole('option', { name: time, exact: true }).click();
  await block.getByRole('button', { name: 'Guardar' }).click();
}

// Cierra el pedido con devolución desde la ventana: el motivo y su único par marcado.
export async function closeWithReturn(page: Page, reason: string): Promise<void> {
  await page.getByRole('button', { name: 'Cerrar con devolución' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cerrar con devolución' });
  await dialog.getByRole('combobox', { name: 'Motivo' }).click();
  await dialog.getByRole('option', { name: reason }).click();
  await dialog.getByRole('checkbox', { name: 'Vuelve a la venta' }).check();
  await expect(dialog.getByText('1 de 1 pares vuelve a la venta')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar con devolución', exact: true }).click();
}

// ---------------------------------------------------------------------------------------------------------
// Devoluciones (order-refunds): el bloque «Devolución», sus hojas y lo que se prepara por la API.

export const refundBlock = (page: Page): Locator => page.getByRole('region', { name: 'Devolución', exact: true });
export const refundSheet = (page: Page, name: string): Locator => page.getByRole('dialog', { name });

// Registra la devolución más antigua por el medio elegido, con el monto que trae la hoja.
export async function registerRefund(page: Page, method: 'QR' | 'Transferencia' | 'Efectivo'): Promise<void> {
  await refundBlock(page).getByRole('button', { name: 'Registrar devolución' }).first().click();
  const sheet = refundSheet(page, 'Registrar devolución');
  await sheet.getByRole('radio', { name: method }).check();
  await sheet.getByRole('button', { name: /^Ya devolví Bs / }).click();
  await expect(sheet).toHaveCount(0);
}

export interface RefundLineSeed {
  lineNo: number;
  units: number;
  restock: boolean;
}

// Lo que dice la API del pedido: las líneas con su nombre y las devoluciones.
export async function readOrder(id: string): Promise<{ lines: { lineNo: number; productName: string }[] }> {
  const api = await asRole('atencion');
  const body = await (await api.get(`/api/orders/${id}`)).json();
  await api.dispose();
  return body;
}

// Atención aparta pares con una devolución (`POST /orders/:id/refunds`); `no` es el siguiente número del pedido.
export async function openPairsRefund(id: string, no: number, lines: RefundLineSeed[]): Promise<void> {
  const api = await asRole('atencion');
  const response = await api.post(`/api/orders/${id}/refunds`, { data: { no, kind: 'PAIRS', lines } });
  expect(response.status(), await response.text()).toBe(200);
  await api.dispose();
}

// Cierra con devolución por la API, sin pares de vuelta: deja el dinero «Por devolver».
export async function closeByApi(id: string): Promise<void> {
  const api = await asRole('atencion');
  const response = await api.post(`/api/orders/${id}/return`, { data: { reason: 'NOT_DELIVERED', restockLines: [] } });
  expect(response.status(), await response.text()).toBe(200);
  await api.dispose();
}

// Quita (`VOID`) todo dinero «Por devolver» que dejaron otros recorridos: la pestaña ordena de la más vieja a la más
// nueva y muestra 20 por página, así que lo que quedó taparía la fila de la prueba. Cumple `CK_order_refunds_state`:
// nota, hora, persona y `key` de la quita, y nada del registro.
const VOID_LEFTOVERS = `UPDATE order_refunds SET status = 'VOID', void_note = 'Limpieza de las pruebas',
  voided_at = now(), voided_by = gen_random_uuid(), last_key = gen_random_uuid() WHERE status = 'DUE'`;

export function voidLeftoverRefunds(): void {
  sql(VOID_LEFTOVERS);
}

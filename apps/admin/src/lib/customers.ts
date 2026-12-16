import { formatPhone } from './phone';
import { dayAndTime } from './orders';

// Lo que el panel lee de `GET /customers` (D5 de admin-orders-crm).
export interface CustomerRow {
  id: string;
  name: string | null;
  phone: string;
  ordersCount: number;
  lastOrderAt: string | null;
  conversationId: string | null;
}

export const NO_CUSTOMERS = 'No hay clientas con ese nombre o WhatsApp';

// Lo que anuncia la región viva al cambiar la búsqueda.
export const resultsText = (total: number): string => (total === 1 ? '1 clienta' : `${total} clientas`);
export const SEARCH_WAIT_MS = 300;

export const customerName = (customer: Pick<CustomerRow, 'name' | 'phone'>): string =>
  customer.name ?? formatPhone(customer.phone);

export function ordersCountText(count: number): string {
  if (count === 0) return 'Sin pedidos';
  return count === 1 ? '1 pedido' : `${count} pedidos`;
}

export const lastOrderText = (iso: string | null): string | null => (iso ? `Último pedido: ${dayAndTime(iso)}` : null);

// Los pedidos de una clienta se piden por los dígitos de su WhatsApp, sin el «+».
export const ordersQuery = (phone: string): string => `orders?q=${phone.replace(/\D/g, '')}&page=1`;

export const chatLinkOf = (conversationId: string): string => `/casos?caso=${conversationId}`;

// La búsqueda de la API: sin texto, la lista por último pedido.
export function customersQuery(text: string, page: number): string {
  const params = new URLSearchParams({ page: String(page) });
  if (text.trim()) params.set('q', text.trim());
  return `customers?${params.toString()}`;
}

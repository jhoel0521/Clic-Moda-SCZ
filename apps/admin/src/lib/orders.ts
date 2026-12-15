import { variantUrl } from './media';
import type { Page } from './types';

// Formas de las respuestas de `GET /orders` y `GET /orders/:id` (D10, D11).
export type OrderStatus = 'RESERVING' | 'RESERVED' | 'CONFIRMING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | 'REJECTED';

export type AttentionReason =
  | 'PAYMENT_TO_CONFIRM'
  | 'LATE_PAYMENT_NO_STOCK'
  | 'SALE_NOT_APPLIED'
  | 'STOCK_PROCESSING_FAILED'
  | 'RESERVING_TIMEOUT'
  | 'EXPIRED_WITH_PAYMENT'
  | 'SALE_AFTER_CLOSE'
  | 'CANCELLED_WITH_PAYMENT'
  | 'PAYMENT_ON_CLOSED_ORDER';

export interface OrderPhoto {
  id: string;
  revision: number;
}

export interface OrderLine {
  lineNo: number;
  sku: string;
  units: number;
  priceCents: number;
  productName: string;
  slug: string | null;
  size: string | null;
  color: string | null;
  photo: OrderPhoto | null;
}

export interface OrderContact {
  phone: string;
  name: string | null;
  recipientName: string | null;
}

export interface Order {
  id: string;
  number: number;
  code: string;
  status: OrderStatus;
  source: 'AGENT' | 'STAFF' | 'WEB';
  totalCents: number;
  deliveryMode: 'DELIVERY' | 'PICKUP';
  createdAt: string;
  expiresAt: string | null;
  attentionReason: AttentionReason | null;
  paymentClaimedAt: string | null;
  contact: OrderContact;
  lines: OrderLine[];
}

export interface WebHold {
  pairs: number;
  orders: number;
  limit: number;
}

export type OrderList = Page<Order> & { webHold: WebHold | null };

// Pestañas de la lista: el valor de la URL (`?grupo=`) y el `group` que entiende la API.
export const GROUPS = {
  esperando: 'awaiting',
  atencion: 'attention',
  pagados: 'paid',
  todos: 'all',
} as const;

export type GroupKey = keyof typeof GROUPS;

export const STATUS_TEXT: Record<OrderStatus, string> = {
  RESERVING: 'Estamos apartando los pares',
  RESERVED: 'Apartado',
  CONFIRMING: 'Pago recibido, lo estamos confirmando',
  PAID: 'Pagado',
  EXPIRED: 'Venció el apartado',
  REJECTED: 'No se pudieron apartar los pares',
  CANCELLED: 'Cancelado',
};

export const ATTENTION_TEXT: Record<AttentionReason, string> = {
  PAYMENT_TO_CONFIRM: 'Pago anotado: falta confirmarlo',
  LATE_PAYMENT_NO_STOCK: 'El pago quedó anotado, pero ya no hay stock de ese par',
  SALE_NOT_APPLIED: 'La venta no se pudo aplicar al stock',
  STOCK_PROCESSING_FAILED: 'El stock no pudo procesar el pedido',
  RESERVING_TIMEOUT: 'No se pudo apartar a tiempo',
  EXPIRED_WITH_PAYMENT: 'Venció con el pago anotado',
  SALE_AFTER_CLOSE: 'Se vendió después de cerrar el pedido',
  CANCELLED_WITH_PAYMENT: 'Se canceló con el pago anotado',
  PAYMENT_ON_CLOSED_ORDER: 'Pago anotado en un pedido cerrado',
};

export const CHAT_HINT = 'Escríbele solo si ella te escribió primero';

const EXPIRED_NOTICE =
  'Venció con el pago anotado. Toca “Confirmar pago”: si el par sigue libre, vuelve a apartarse. ' +
  'Si no hay stock, ofrece otro par o devuelve el dinero y cancela el pedido';

export const money = (cents: number): string => `Bs ${(cents / 100).toFixed(2).replace('.', ',')}`;

const describeLine = (line: OrderLine): string => {
  const parts = [line.productName];
  if (line.size) parts.push(`talla ${line.size}`);
  if (line.color) parts.push(line.color);
  const text = parts.join(', ');
  return line.units > 1 ? `${text} (${line.units} pares)` : text;
};

// Lo pedido en palabras: la primera línea y «+N más» si hay otras.
export function lineText(order: Pick<Order, 'lines'>): string {
  const [first, ...rest] = order.lines;
  if (!first) return '';
  return rest.length > 0 ? `${describeLine(first)} +${rest.length} más` : describeLine(first);
}

const minutesText = (minutes: number): string =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

// «Quedan 12 min»; nulo si no hay vencimiento o ya pasó.
export function timeLeft(expiresAt: string | null, now: number): string | null {
  if (!expiresAt) return null;
  const left = new Date(expiresAt).getTime() - now;
  return left > 0 ? `Quedan ${minutesText(Math.ceil(left / 60_000))}` : null;
}

export function webHoldText(webHold: WebHold | null): string | null {
  if (!webHold) return null;
  const orders = `${webHold.orders} ${webHold.orders === 1 ? 'pedido' : 'pedidos'}`;
  return `Apartados sin pago desde la web: ${webHold.pairs} de ${webHold.limit} pares, en ${orders}`;
}

export const expiredWithPaymentNotice = (order: Pick<Order, 'status' | 'paymentClaimedAt'>): string | null =>
  order.status === 'EXPIRED' && order.paymentClaimedAt ? EXPIRED_NOTICE : null;

// Enlace a `wa.me` con el saludo ya escrito; el nombre es el de la clienta o el de quien recibe.
export function chatLink(order: Pick<Order, 'code' | 'contact'>): string {
  const { phone, name, recipientName } = order.contact;
  const who = name || recipientName;
  const text = `Hola${who ? ` ${who}` : ''}, te escribimos por tu pedido ${order.code}`;
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export const photoUrl = (photo: OrderPhoto | null): string | null => (photo ? variantUrl(photo, 'thumb') : null);

// `GET /orders/:id` responde el pedido con el contacto del personal (`customerPhone`, `customerName`) y el
// vencimiento solo en cada línea; la lista trae `contact.phone`, `contact.name` y `expiresAt` del pedido.
// El panel acepta las dos formas y las lleva a la de la lista.
type RawLine = OrderLine & { reservationStatus?: string | null; expiresAt?: string | null };
type RawContact = Partial<OrderContact> & { customerPhone?: string; customerName?: string | null };
export type RawOrder = Omit<Order, 'contact' | 'expiresAt' | 'lines'> & {
  contact: RawContact;
  expiresAt?: string | null;
  lines: RawLine[];
};

const earliestActive = (lines: RawLine[]): string | null => {
  const active = lines.filter((line) => line.reservationStatus === 'ACTIVE');
  const dates = active.flatMap((line) => (line.expiresAt ? [line.expiresAt] : []));
  return dates.length > 0 ? dates.reduce((a, b) => (a < b ? a : b)) : null;
};

export function normalizeOrder(raw: RawOrder): Order {
  const { contact } = raw;
  return {
    ...raw,
    expiresAt: raw.expiresAt ?? earliestActive(raw.lines),
    contact: {
      phone: contact.phone ?? contact.customerPhone ?? '',
      name: contact.name ?? contact.customerName ?? null,
      recipientName: contact.recipientName ?? null,
    },
  };
}

export const IN_TRANSIT: readonly OrderStatus[] = ['RESERVING', 'CONFIRMING'];
// Estados en los que la API deja confirmar el pago o cancelar.
export const ACTIONABLE: readonly OrderStatus[] = ['RESERVING', 'RESERVED', 'EXPIRED'];

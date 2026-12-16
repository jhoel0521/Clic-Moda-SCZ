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
  // Solo los trae el detalle (`GET /orders/:id`).
  reservationStatus?: string | null;
  saleFailed?: boolean;
  salePending?: boolean;
}

export interface OrderContact {
  phone: string;
  name: string | null;
  recipientName: string | null;
  deliveryAddress: string | null;
}

export type DeliveryStatus = 'PENDING' | 'PREPARED' | 'DELIVERED';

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
  paidAt: string | null;
  deliveryStatus: DeliveryStatus;
  preparedAt: string | null;
  deliveredAt: string | null;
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
  SALE_NOT_APPLIED: 'La venta no se descontó del inventario',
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
type RawLine = OrderLine & { expiresAt?: string | null };
type RawContact = Partial<OrderContact> & { customerPhone?: string; customerName?: string | null };
type DeliveryFields = 'paidAt' | 'deliveryStatus' | 'preparedAt' | 'deliveredAt';
export type RawOrder = Omit<Order, 'contact' | 'expiresAt' | 'lines' | DeliveryFields> &
  Partial<Pick<Order, DeliveryFields>> & {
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
      deliveryAddress: contact.deliveryAddress ?? null,
    },
    paidAt: raw.paidAt ?? null,
    deliveryStatus: raw.deliveryStatus ?? 'PENDING',
    preparedAt: raw.preparedAt ?? null,
    deliveredAt: raw.deliveredAt ?? null,
  };
}

export const IN_TRANSIT: readonly OrderStatus[] = ['RESERVING', 'CONFIRMING'];
// Estados en los que la API deja confirmar el pago.
export const ACTIONABLE: readonly OrderStatus[] = ['RESERVING', 'RESERVED', 'EXPIRED'];

// Pago anotado y la venta sin aplicar: el par sigue apartado, pero no se debe entregar.
export const isHeldSale = (order: Pick<Order, 'status' | 'attentionReason'>): boolean =>
  order.status === 'CONFIRMING' && order.attentionReason === 'SALE_NOT_APPLIED';

const hasLine = (order: Pick<Order, 'lines'>, flag: 'salePending' | 'saleFailed'): boolean =>
  order.lines.some((line) => line[flag] === true);

// La API deja cancelar en `ACTIONABLE`, y un pedido con la venta retenida solo si ninguna venta sigue en camino.
export const canCancel = (order: Order): boolean =>
  ACTIONABLE.includes(order.status) || (isHeldSale(order) && !hasLine(order, 'salePending'));

const HELD = 'El pago está anotado y el par sigue apartado';
const HELD_ROW =
  'Pago anotado, sin descontar del inventario. No le des el par a la clienta todavía: abre el pedido para ver qué hacer.';
const HELD_PENDING = `${HELD}. La venta se sigue intentando: no le des el par a la clienta todavía y espera.`;
const HELD_FAILED = `${HELD}, pero la venta no se pudo descontar del inventario. No le des el par a la clienta. Devuelve el dinero y cancela el pedido.`;
const HELD_LOST = `${HELD}, pero la venta no llegó al inventario. No le des el par a la clienta todavía. Pide al Gerente que reenvíe la venta, o devuelve el dinero y cancela el pedido.`;

// Aviso de la fila: la lista no trae el estado de las reservas, así que es uno solo.
export const orderNotice = (order: Order): string | null =>
  isHeldSale(order) ? HELD_ROW : expiredWithPaymentNotice(order);

// Aviso del detalle: elige por las líneas no vendidas (venta pendiente, fallida o evento perdido).
export function detailNotice(order: Order): string | null {
  if (!isHeldSale(order)) return expiredWithPaymentNotice(order);
  if (hasLine(order, 'salePending')) return HELD_PENDING;
  return hasLine(order, 'saleFailed') ? HELD_FAILED : HELD_LOST;
}

const REFUND = 'Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.';
const SOLD_LINES = 'Los vendidos no vuelven solos: si la clienta los devuelve, regístralos como ingreso en Inventario.';

// Texto del diálogo de cancelar con el pago anotado; nulo si no hay pago que devolver.
export function cancelMessage(order: Order): string[] | null {
  if (!order.paymentClaimedAt && !isHeldSale(order)) return null;
  const sold = order.lines.some((line) => line.reservationStatus === 'SOLD');
  return sold ? [REFUND, SOLD_LINES] : [REFUND];
}

// Pasos de la entrega en «Pagados»: el valor de la URL (`?entrega=`) y el `delivery` que entiende la API.
export const DELIVERY_FILTERS = { preparar: 'pending', preparados: 'prepared', entregados: 'delivered' } as const;
export type DeliveryKey = keyof typeof DELIVERY_FILTERS;

const LA_PAZ = 'America/La_Paz';
const stamp = new Intl.DateTimeFormat('es-BO', {
  timeZone: LA_PAZ,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// «15/12, 15:00» en la hora de La Paz.
export function dayAndTime(iso: string): string {
  const parts = Object.fromEntries(stamp.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month}, ${parts.hour}:${parts.minute}`;
}

function sinceText(paidAt: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(paidAt).getTime()) / 60_000));
  if (minutes < 1) return 'Pagado hace un momento';
  if (minutes < 60) return `Pagado hace ${minutes} min`;
  return minutes < 1440 ? `Pagado hace ${Math.floor(minutes / 60)} h` : `Pagado hace ${Math.floor(minutes / 1440)} d`;
}

// El paso de la entrega en palabras: «Pagado hace 2 h», «Preparado» o «Entregado el 15/12, 15:00».
export function deliveryStepText(order: Order, now: number): string {
  if (order.deliveryStatus === 'PREPARED') return 'Preparado';
  if (order.deliveryStatus === 'DELIVERED')
    return order.deliveredAt ? `Entregado el ${dayAndTime(order.deliveredAt)}` : 'Entregado';
  return order.paidAt ? sinceText(order.paidAt, now) : 'Por preparar';
}

export type DeliveryAction = 'address' | 'prepare' | 'deliver';

// La acción principal del bloque «Entrega»; nula si no hay (no pagado o ya entregado).
export function nextDeliveryAction(order: Order): DeliveryAction | null {
  if (order.status !== 'PAID') return null;
  if (order.deliveryStatus === 'PREPARED') return 'deliver';
  if (order.deliveryStatus === 'DELIVERED') return null;
  const missing = order.deliveryMode === 'DELIVERY' && !order.contact.deliveryAddress;
  return missing ? 'address' : 'prepare';
}

// Quien recibe: el nombre de quien recibe, si no el de la clienta, si no «la clienta».
export const receiverName = (order: Pick<Order, 'contact'>): string =>
  order.contact.recipientName || order.contact.name || 'la clienta';

import { variantUrl } from './media';
import type { Refund, RefundDue } from './refunds';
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
  // Estante de la variante (detalle y acciones); nulo si no tiene.
  location?: string | null;
  // Pares de la línea apartados con devoluciones vivas (detalle y acciones); falta en la lista.
  outUnits?: number;
}

export interface OrderContact {
  phone: string;
  name: string | null;
  recipientName: string | null;
  // El teléfono de quien recibe solo lo traen el detalle y las acciones; nulo es «el de la clienta».
  recipientPhone: string | null;
  deliveryAddress: string | null;
  city: string | null;
}

export type DeliveryMode = 'DELIVERY' | 'PICKUP' | 'TERMINAL';
export type DeliveryStatus = 'PENDING' | 'PREPARED' | 'SENT' | 'DELIVERED' | 'RETURNED';
export type ProblemKind = 'PAIR_MISSING' | 'PAIR_DAMAGED' | 'NOT_RECEIVED' | 'OTHER';
export type ReturnReason = 'PAIR_MISSING' | 'PAIR_DAMAGED' | 'NOT_DELIVERED' | 'CUSTOMER_DECLINED' | 'OTHER';
export type RestockState = 'APPLIED' | 'PENDING' | 'FAILED';

// Problema abierto de un pedido: el tipo, la nota (nula si no hay) y la hora en que se reportó.
export interface OrderProblem {
  kind: ProblemKind;
  note: string | null;
  at: string;
}

// Si el par de una línea volvió a Inventario (solo en un pedido cerrado con devolución).
export interface RestockEntry {
  lineNo: number;
  state: RestockState;
}

export interface Order {
  id: string;
  number: number;
  code: string;
  status: OrderStatus;
  source: 'AGENT' | 'STAFF' | 'WEB';
  totalCents: number;
  deliveryMode: DeliveryMode;
  createdAt: string;
  expiresAt: string | null;
  attentionReason: AttentionReason | null;
  paymentClaimedAt: string | null;
  paidAt: string | null;
  deliveryStatus: DeliveryStatus;
  preparedAt: string | null;
  sentAt: string | null;
  sentBy: string | null;
  deliveredAt: string | null;
  returnedAt: string | null;
  returnedBy: string | null;
  returnReason: ReturnReason | null;
  // Números de línea (desde 1) cuyo par se marcó para volver a la venta.
  returnedLines: number[];
  pickupAt: string | null;
  // Lo siguiente solo lo traen el detalle y las acciones; en la lista llegan nulos o vacíos.
  note: string | null;
  tracking: string | null;
  returnNote: string | null;
  problem: OrderProblem | null;
  restock: RestockEntry[];
  contact: OrderContact;
  lines: OrderLine[];
  // Las devoluciones, en orden de `no` (detalle y acciones); en la lista llegan vacías.
  refunds: Refund[];
  // Lo que debe la fila (solo la lista, y nulo para Despacho o si no debe nada).
  refundDue: RefundDue | null;
}

export interface WebHold {
  pairs: number;
  orders: number;
  limit: number;
}

// `refundsDue`: cuántos pedidos deben dinero (nulo para Despacho). `serverNow`: la hora del servidor.
export type OrderList = Page<Order> & { webHold: WebHold | null; refundsDue: number | null; serverNow: string | null };

// Pestañas de la lista: el valor de la URL (`?grupo=`) y el `group` que entiende la API.
export const GROUPS = {
  esperando: 'awaiting',
  atencion: 'attention',
  devolver: 'refund',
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

// «Bs 1.280,00»: miles con punto y centavos con coma, igual que la tienda (`formatBs`).
export const money = (cents: number): string => {
  const [whole = '0', fraction = '00'] = (cents / 100).toFixed(2).split('.');
  return `Bs ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${fraction}`;
};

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
// Lo que una respuesta puede no traer: los nulos de la entrega, el paso y las listas.
const NULLABLE_KEYS = [
  'paidAt',
  'preparedAt',
  'sentAt',
  'sentBy',
  'deliveredAt',
  'returnedAt',
  'returnedBy',
  'returnReason',
  'pickupAt',
  'note',
  'tracking',
  'returnNote',
  'problem',
] as const;
type NullableKey = (typeof NULLABLE_KEYS)[number];
type DeliveryFields = NullableKey | 'deliveryStatus' | 'returnedLines' | 'restock';
// Una API anterior no manda las devoluciones: se leen como ninguna.
type RefundFields = 'refunds' | 'refundDue';
export type RawOrder = Omit<Order, 'contact' | 'expiresAt' | 'lines' | DeliveryFields | RefundFields> &
  Partial<Pick<Order, DeliveryFields | RefundFields>> & {
    contact: RawContact;
    expiresAt?: string | null;
    lines: RawLine[];
  };

const earliestActive = (lines: RawLine[]): string | null => {
  const active = lines.filter((line) => line.reservationStatus === 'ACTIVE');
  const dates = active.flatMap((line) => (line.expiresAt ? [line.expiresAt] : []));
  return dates.length > 0 ? dates.reduce((a, b) => (a < b ? a : b)) : null;
};

function normalizeContact(contact: RawContact): OrderContact {
  return {
    phone: contact.phone ?? contact.customerPhone ?? '',
    name: contact.name ?? contact.customerName ?? null,
    recipientName: contact.recipientName ?? null,
    recipientPhone: contact.recipientPhone ?? null,
    deliveryAddress: contact.deliveryAddress ?? null,
    city: contact.city ?? null,
  };
}

// Lo que falta pasa a nulo; los pasos, a `PENDING`; las listas, a vacías.
function normalizeDelivery(raw: RawOrder): Pick<Order, DeliveryFields> {
  const nulls = Object.fromEntries(NULLABLE_KEYS.map((key) => [key, raw[key] ?? null])) as Pick<Order, NullableKey>;
  return {
    ...nulls,
    deliveryStatus: raw.deliveryStatus ?? 'PENDING',
    returnedLines: raw.returnedLines ?? [],
    restock: raw.restock ?? [],
  };
}

export function normalizeOrder(raw: RawOrder): Order {
  return {
    ...raw,
    ...normalizeDelivery(raw),
    refunds: raw.refunds ?? [],
    refundDue: raw.refundDue ?? null,
    expiresAt: raw.expiresAt ?? earliestActive(raw.lines),
    contact: normalizeContact(raw.contact),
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

// Filtros de «Pagados»: el valor de la URL (`?entrega=`) y el `delivery` que entiende la API.
export const DELIVERY_FILTERS = { 'por-entregar': 'open', entregados: 'closed' } as const;
export type DeliveryKey = keyof typeof DELIVERY_FILTERS;

// Los valores de antes (`preparar` y `preparados`) abren «Por entregar»; uno desconocido, nulo.
export function deliveryKeyOf(value: string | null): DeliveryKey | null {
  if (value === 'preparar' || value === 'preparados') return 'por-entregar';
  return value !== null && Object.hasOwn(DELIVERY_FILTERS, value) ? (value as DeliveryKey) : null;
}

const LA_PAZ = 'America/La_Paz';
const stamp = new Intl.DateTimeFormat('es-BO', {
  timeZone: LA_PAZ,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: LA_PAZ });

// El día en La Paz como `2026-12-15`; sirve para saber si dos horas caen el mismo día.
export const laPazDay = (value: string | number): string => dayKey.format(new Date(value));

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

const withTime = (label: string, iso: string | null): string => (iso ? `${label} el ${dayAndTime(iso)}` : label);

// El paso de la entrega en palabras: «Pagado hace 2 h», «Listo», «En camino», «Entregado el 15/12, 15:00»
// o «Cerrado con devolución el 15/12, 15:00».
export function deliveryStepText(order: Order, now: number): string {
  if (order.deliveryStatus === 'RETURNED') return withTime('Cerrado con devolución', order.returnedAt);
  if (order.deliveryStatus === 'DELIVERED') return withTime('Entregado', order.deliveredAt);
  if (order.deliveryStatus === 'SENT') return 'En camino';
  if (order.deliveryStatus === 'PREPARED') return 'Listo';
  return order.paidAt ? sinceText(order.paidAt, now) : 'Por preparar';
}

// Quien recibe: el nombre de quien recibe, si no el de la clienta, si no «la clienta».
export const receiverName = (order: Pick<Order, 'contact'>): string =>
  order.contact.recipientName || order.contact.name || 'la clienta';

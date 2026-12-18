import type { DeskSearch } from './desk-query.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  LineStatus,
  OrderSource,
  OrderStatus,
} from './value-objects/order-values.js';

// Los grupos de la lista del personal (D10 «Grupos»). `refund`: con una devolución `DUE`
// (order-refunds D3).
export type DeskGroup = 'awaiting' | 'attention' | 'refund' | 'paid' | 'all';

// El filtro de entrega de la lista (D3): un paso, o `OPEN` (`PENDING`, `PREPARED` y `SENT`) y `CLOSED`
// (`DELIVERED` y `RETURNED`).
export type DeskDelivery = DeliveryStatus | 'OPEN' | 'CLOSED';

export interface DeskFilter {
  group: DeskGroup;
  // Despacho: el grupo se ignora y el único filtro de estado es `PAID`.
  onlyPaid: boolean;
  search: DeskSearch | null;
  // Un filtro de entrega: solo pedidos `PAID` en esos pasos, y el grupo se ignora (D3, D5).
  delivery: DeskDelivery | null;
  // Desde 1.
  page: number;
  pageSize: number;
}

export interface DeskRowLine {
  lineNo: number;
  variantId: string;
  sku: string;
  units: number;
  priceCents: number;
  status: LineStatus;
}

// Lo que debe un pedido (order-refunds D3): la suma de sus devoluciones `DUE` y la hora en que se
// abrió la más antigua.
export interface DeskRefundDue {
  cents: number;
  since: Date;
}

// Una fila de la lista: el pedido con el contacto de la clienta y sus líneas. Es un dato del personal.
export interface DeskRow {
  id: string;
  number: number;
  status: OrderStatus;
  source: OrderSource;
  deliveryMode: DeliveryMode;
  totalCents: number;
  createdAt: Date;
  // El menor vencimiento de las reservas `ACTIVE` del pedido, o nulo.
  expiresAt: Date | null;
  attentionReason: AttentionReason | null;
  paymentClaimedAt: Date | null;
  paidAt: Date | null;
  deliveryStatus: DeliveryStatus;
  // La hora de cada paso: nula si el pedido no lo hizo. Un `RETURNED` no tiene `deliveredAt`.
  preparedAt: Date | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  returnedAt: Date | null;
  // La cita del recojo, o nula.
  pickupAt: Date | null;
  // Dato personal del personal: nunca sale en una vista pública.
  deliveryAddress: string | null;
  // La ciudad de destino de un envío por terminal, o nula.
  deliveryCity: string | null;
  customerPhone: string;
  customerName: string | null;
  recipientName: string | null;
  lines: DeskRowLine[];
  // Null si el pedido no tiene ninguna devolución `DUE`.
  refundDue: DeskRefundDue | null;
}

// Lectura de solo lectura de los pedidos para el personal. Lo implementa `SqlOrderDeskReader`.
export interface OrderDeskReader {
  // Del más nuevo al más viejo (`createdAt` y después `number`, descendentes), con el total sin paginar.
  // Con `delivery`: los pasos por entregar y `OPEN`, del pago más antiguo al más nuevo; `DELIVERED` y
  // `CLOSED`, del cierre (`COALESCE(delivered_at, returned_at)`) más nuevo al más antiguo, sin hora al
  // final. El desempate es `number`, en el mismo sentido. El grupo `refund` (sin `onlyPaid` ni
  // `delivery`) va al revés: de la devolución `DUE` abierta hace más tiempo, y después `number` ascendente.
  list(filter: DeskFilter): Promise<{ rows: DeskRow[]; total: number }>;
  // Cuántos pedidos tienen al menos una devolución `DUE`, sin filtro (order-refunds D3).
  refundsDue(): Promise<number>;
  // Los pares y los pedidos `WEB` en `RESERVING` o `RESERVED`.
  webHold(): Promise<{ pairs: number; orders: number }>;
}

export const ORDER_DESK_READER = Symbol('OrderDeskReader');

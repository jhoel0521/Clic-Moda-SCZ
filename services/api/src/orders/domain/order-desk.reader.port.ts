import type { DeskSearch } from './desk-query.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  LineStatus,
  OrderSource,
  OrderStatus,
} from './value-objects/order-values.js';

// Los grupos de la lista del personal (D10 «Grupos»).
export type DeskGroup = 'awaiting' | 'attention' | 'paid' | 'all';

export interface DeskFilter {
  group: DeskGroup;
  // Despacho: el grupo se ignora y el único filtro de estado es `PAID`.
  onlyPaid: boolean;
  search: DeskSearch | null;
  // Un paso de entrega: solo pedidos `PAID` en ese paso, y el grupo se ignora (D5).
  delivery: DeliveryStatus | null;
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
  // Dato personal del personal: nunca sale en una vista pública.
  deliveryAddress: string | null;
  customerPhone: string;
  customerName: string | null;
  recipientName: string | null;
  lines: DeskRowLine[];
}

// Lectura de solo lectura de los pedidos para el personal. Lo implementa `SqlOrderDeskReader`.
export interface OrderDeskReader {
  // Del más nuevo al más viejo (`createdAt` y después `number`, descendentes), con el total sin paginar.
  // Con `delivery`: `PENDING` y `PREPARED` del pago más antiguo al más nuevo, `DELIVERED` de la entrega
  // más nueva a la más antigua; el desempate es `number` en el mismo sentido.
  list(filter: DeskFilter): Promise<{ rows: DeskRow[]; total: number }>;
  // Los pares y los pedidos `WEB` en `RESERVING` o `RESERVED`.
  webHold(): Promise<{ pairs: number; orders: number }>;
}

export const ORDER_DESK_READER = Symbol('OrderDeskReader');

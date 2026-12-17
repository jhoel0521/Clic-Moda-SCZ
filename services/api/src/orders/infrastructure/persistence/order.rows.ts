import { Order } from '../../domain/entities/order.entity.js';
import { OrderLine } from '../../domain/entities/order-line.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import { OrderLinkCode } from '../../domain/value-objects/order-link-code.vo.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  ExpireReason,
  LineStatus,
  OrderRejectReason,
  OrderSource,
  OrderStatus,
} from '../../domain/value-objects/order-values.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';

// Filas de `orders` y `order_lines` tal como las devuelve Postgres, y su conversión a `Order`.

export const ORDER_COLUMNS = `id, number, customer_id, source, status, status_since, delivery_mode,
  ref, recipient_name, attempt, payment_claimed_at, payment_claimed_by, paid_at, reject_reason,
  expire_reason, attention_reason, cart_code, created_by, request_hash, created_at, updated_at, account_id,
  delivery_status, prepared_at, prepared_by, delivered_at, delivered_by, delivery_address, link_code`;

export const LINE_COLUMNS = `order_id, line_no, variant_id, units, price_cents, sku, reservation_id,
  reservation_status, reject_reason`;

export interface OrderRow {
  id: string;
  // `bigint` llega como texto.
  number: string;
  customer_id: string;
  source: OrderSource;
  status: OrderStatus;
  status_since: Date;
  delivery_mode: DeliveryMode;
  ref: string | null;
  recipient_name: string | null;
  attempt: number;
  payment_claimed_at: Date | null;
  payment_claimed_by: string | null;
  paid_at: Date | null;
  reject_reason: OrderRejectReason | null;
  expire_reason: ExpireReason | null;
  attention_reason: AttentionReason | null;
  cart_code: string | null;
  created_by: string | null;
  request_hash: string;
  created_at: Date;
  updated_at: Date;
  account_id: string | null;
  delivery_status: DeliveryStatus;
  prepared_at: Date | null;
  prepared_by: string | null;
  delivered_at: Date | null;
  delivered_by: string | null;
  delivery_address: string | null;
  link_code: string;
}

export interface OrderLineRow {
  order_id: string;
  line_no: number;
  variant_id: string;
  units: number;
  price_cents: number;
  sku: string;
  reservation_id: string;
  reservation_status: LineStatus;
  reject_reason: OrderRejectReason | null;
}

export const toOrderLine = (row: OrderLineRow): OrderLine =>
  OrderLine.restore({
    lineNo: row.line_no,
    variantId: row.variant_id,
    sku: row.sku,
    units: row.units,
    priceCents: row.price_cents,
    reservationId: row.reservation_id,
    status: row.reservation_status,
    rejectReason: row.reject_reason,
  });

// El paso de entrega con sus horas, sus personas y la dirección (D1).
const deliveryOf = (row: OrderRow) => ({
  deliveryStatus: row.delivery_status,
  preparedAt: row.prepared_at,
  preparedBy: row.prepared_by,
  deliveredAt: row.delivered_at,
  deliveredBy: row.delivered_by,
  deliveryAddress: row.delivery_address,
});

// Las fechas, el pago y los motivos del pedido.
const trackingOf = (row: OrderRow) => ({
  statusSince: row.status_since,
  paymentClaimedAt: row.payment_claimed_at,
  paymentClaimedBy: row.payment_claimed_by,
  paidAt: row.paid_at,
  rejectReason: row.reject_reason,
  expireReason: row.expire_reason,
  attentionReason: row.attention_reason,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const toOrder = (row: OrderRow, lines: OrderLineRow[]): Order =>
  Order.restore({
    id: row.id,
    number: Number(row.number),
    customerId: row.customer_id,
    source: row.source,
    status: row.status,
    deliveryMode: row.delivery_mode,
    ref: row.ref === null ? null : Ref.of(row.ref),
    recipientName: row.recipient_name,
    attempt: row.attempt,
    cartCode: row.cart_code === null ? null : CartCode.parse(row.cart_code),
    linkCode: OrderLinkCode.of(row.link_code),
    createdBy: row.created_by,
    lines: lines.map(toOrderLine),
    ...trackingOf(row),
    ...deliveryOf(row),
  });

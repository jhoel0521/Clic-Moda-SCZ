import { Order } from '../../domain/entities/order.entity.js';
import { OrderLine } from '../../domain/entities/order-line.js';
import type { OrderRefund, RefundLine } from '../../domain/entities/order-refund.js';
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
  ProblemKind,
  ReturnReason,
} from '../../domain/value-objects/order-values.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';
import type {
  RefundKind,
  RefundMethod,
  RefundStatus,
} from '../../domain/value-objects/refund-values.js';

// Filas de `orders` y `order_lines` tal como las devuelve Postgres, y su conversión a `Order`.

export const ORDER_COLUMNS = `id, number, customer_id, source, status, status_since, delivery_mode,
  ref, recipient_name, attempt, payment_claimed_at, payment_claimed_by, paid_at, reject_reason,
  expire_reason, attention_reason, cart_code, created_by, request_hash, created_at, updated_at, account_id,
  delivery_status, prepared_at, prepared_by, delivered_at, delivered_by, delivery_address, link_code,
  sent_at, sent_by, pickup_at, delivery_city, recipient_phone, tracking, warehouse_note, problem_kind,
  problem_note, problem_at, problem_by, returned_at, returned_by, return_reason, return_note,
  returned_lines`;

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
  sent_at: Date | null;
  sent_by: string | null;
  pickup_at: Date | null;
  delivery_city: string | null;
  recipient_phone: string | null;
  tracking: string | null;
  warehouse_note: string | null;
  problem_kind: ProblemKind | null;
  problem_note: string | null;
  problem_at: Date | null;
  problem_by: string | null;
  returned_at: Date | null;
  returned_by: string | null;
  return_reason: ReturnReason | null;
  return_note: string | null;
  // `smallint[]` llega como una lista de números.
  returned_lines: number[] | null;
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

// Las devoluciones del pedido con sus líneas en `json_agg`, en orden de `refund_no` (order-refunds D3).
// Una devolución sin líneas trae una lista vacía.
export const SELECT_REFUNDS = `
  SELECT r.refund_no, r.kind, r.status, r.amount_cents, r.note, r.opened_at, r.opened_by,
    r.after_delivery, r.returned_cents, r.method, r.done_note, r.done_at, r.done_by, r.void_note,
    r.voided_at, r.voided_by, r.last_key,
    COALESCE((SELECT json_agg(json_build_object('lineNo', l.line_no, 'units', l.units,
        'restock', l.restock) ORDER BY l.line_no)
      FROM order_refund_lines l
      WHERE l.order_id = r.order_id AND l.refund_no = r.refund_no), '[]'::json) AS lines
  FROM order_refunds r
  WHERE r.order_id = $1
  ORDER BY r.refund_no`;

export interface OrderRefundRow {
  refund_no: number;
  kind: RefundKind;
  status: RefundStatus;
  amount_cents: number;
  note: string | null;
  opened_at: Date;
  opened_by: string | null;
  after_delivery: boolean;
  returned_cents: number | null;
  method: RefundMethod | null;
  done_note: string | null;
  done_at: Date | null;
  done_by: string | null;
  void_note: string | null;
  voided_at: Date | null;
  voided_by: string | null;
  last_key: string | null;
  lines: RefundLine[];
}

// Las horas conservan el milisegundo: «corregir» compara la hora exacta de lo registrado o lo quitado.
export const toRefund = (row: OrderRefundRow): OrderRefund => ({
  ...{ no: row.refund_no, kind: row.kind, status: row.status, amountCents: row.amount_cents },
  ...{ note: row.note, openedAt: row.opened_at, openedBy: row.opened_by },
  ...{ afterDelivery: row.after_delivery, returnedCents: row.returned_cents, method: row.method },
  ...{ doneNote: row.done_note, doneAt: row.done_at, doneBy: row.done_by },
  ...{ voidNote: row.void_note, voidedAt: row.voided_at, voidedBy: row.voided_by },
  lines: row.lines.map(({ lineNo, units, restock }) => ({ lineNo, units, restock })),
  lastKey: row.last_key,
});

// El paso de entrega con sus horas, sus personas y la dirección (D1). Las horas conservan el
// milisegundo: `pg` lee `timestamptz` como `Date` y «volver un paso» compara la hora exacta.
const deliveryOf = (row: OrderRow) => ({
  deliveryStatus: row.delivery_status,
  preparedAt: row.prepared_at,
  preparedBy: row.prepared_by,
  deliveredAt: row.delivered_at,
  deliveredBy: row.delivered_by,
  deliveryAddress: row.delivery_address,
});

// «Salió» y los datos de la entrega que solo ve el personal, con las notas (D7).
const dispatchOf = (row: OrderRow) => ({
  sentAt: row.sent_at,
  sentBy: row.sent_by,
  deliveryCity: row.delivery_city,
  recipientPhone: row.recipient_phone,
  pickupAt: row.pickup_at,
  tracking: row.tracking,
  warehouseNote: row.warehouse_note,
});

// El problema abierto y el cierre con devolución: cada grupo es nulo junto.
const problemAndReturnOf = (row: OrderRow) => ({
  problemKind: row.problem_kind,
  problemNote: row.problem_note,
  problemAt: row.problem_at,
  problemBy: row.problem_by,
  returnedAt: row.returned_at,
  returnedBy: row.returned_by,
  returnReason: row.return_reason,
  returnNote: row.return_note,
  returnedLines: row.returned_lines,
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

export const toOrder = (row: OrderRow, lines: OrderLineRow[], refunds: OrderRefundRow[]): Order =>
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
    refunds: refunds.map(toRefund),
    ...trackingOf(row),
    ...deliveryOf(row),
    ...dispatchOf(row),
    ...problemAndReturnOf(row),
  });

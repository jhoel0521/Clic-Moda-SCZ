import { Order, type OrderProps } from '../domain/entities/order.entity.js';
import { OrderLine } from '../domain/entities/order-line.js';
import { OrderLinkCode } from '../domain/value-objects/order-link-code.vo.js';
import type { ReservationSnapshot, SnapshotStatus } from '../domain/reservation-snapshot.js';
import type {
  LineStatus,
  OrderRejectReason,
  OrderStatus,
} from '../domain/value-objects/order-values.js';

// Ayudas de prueba que arman un pedido en un estado dado y las filas leídas de sus reservas. Solo
// las importan las pruebas.

export const ORDER_ID = '11111111-1111-4111-8111-111111111111';
export const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
export const ORDER_NUMBER = 7;
export const BASE_TIME = new Date('2026-12-02T10:00:00.000Z');
export const PAYMENT_AT = new Date('2026-12-02T09:59:00.000Z');
export const STAFF_ID = '33333333-3333-4333-8333-333333333333';

// Una línea: su estado o, si hace falta, también su reserva vigente y su motivo de rechazo.
export type LineSpec =
  | LineStatus
  | { status: LineStatus; reservationId?: string; rejectReason?: OrderRejectReason | null };

// Opciones del pedido: cualquier campo de `OrderProps` y `paid` para anotar el pago.
export type OrderOptions = Partial<Omit<OrderProps, 'status' | 'lines'>> & { paid?: boolean };

// Id de la reserva vigente de una línea cuando la prueba no lo fija.
export const resOf = (lineNo: number): string => `res-${lineNo}`;

function lineOf(spec: LineSpec, index: number): OrderLine {
  const { status, reservationId, rejectReason } =
    typeof spec === 'string' ? { status: spec } : spec;
  const lineNo = index + 1;
  return OrderLine.restore({
    lineNo,
    variantId: `variant-${lineNo}`,
    sku: `SKU-${lineNo}`,
    units: 1,
    priceCents: 10000,
    reservationId: reservationId ?? resOf(lineNo),
    status,
    rejectReason: rejectReason ?? null,
  });
}

// El pedido todavía sin paso de entrega: por preparar, sin horas, personas ni dirección.
const NO_DELIVERY_YET = {
  ...{ deliveryStatus: 'PENDING' as const, preparedAt: null, preparedBy: null },
  ...{ deliveredAt: null, deliveredBy: null, deliveryAddress: null },
};

function baseProps(status: OrderStatus, lines: OrderLine[]): OrderProps {
  return {
    id: ORDER_ID,
    number: ORDER_NUMBER,
    customerId: CUSTOMER_ID,
    source: 'STAFF',
    status,
    statusSince: BASE_TIME,
    deliveryMode: 'DELIVERY',
    ref: null,
    recipientName: 'Ana',
    attempt: 1,
    paymentClaimedAt: null,
    paymentClaimedBy: null,
    paidAt: null,
    rejectReason: null,
    expireReason: null,
    attentionReason: null,
    ...NO_DELIVERY_YET,
    ...{ cartCode: null, linkCode: OrderLinkCode.generate() },
    createdBy: STAFF_ID,
    lines,
    ...{ createdAt: BASE_TIME, updatedAt: BASE_TIME },
  };
}

// Un pedido en `status`, con sus líneas numeradas desde 1 y su número ya asignado.
export function orderIn(
  status: OrderStatus,
  lines: readonly LineSpec[],
  options: OrderOptions = {}
): Order {
  const { paid, ...overrides } = options;
  const payment = paid ? { paymentClaimedAt: PAYMENT_AT, paymentClaimedBy: STAFF_ID } : {};
  return Order.restore({ ...baseProps(status, lines.map(lineOf)), ...payment, ...overrides });
}

// Una fila leída de una reserva del titular.
export function snap(
  reservationId: string,
  lineNo: number,
  status: SnapshotStatus,
  extra: Partial<ReservationSnapshot> = {}
): ReservationSnapshot {
  return {
    reservationId,
    lineNo,
    status,
    rejectReason: null,
    expiresAt: null,
    frozenUntil: null,
    saleFailed: false,
    salePending: false,
    ...extra,
  };
}

// Una hora a `seconds` segundos de `BASE_TIME`.
export const at = (seconds: number): Date => new Date(BASE_TIME.getTime() + seconds * 1000);

// Los eventos acumulados, cada uno con su tipo y su payload, para comparar en las pruebas.
export const pulled = (order: Order): ({ type: string } & Record<string, unknown>)[] =>
  order.pullEvents().map((event) => ({ type: event.type, ...event.toPayload() }));

export const typesOf = (events: readonly { type: string }[]): string[] =>
  events.map((event) => event.type);

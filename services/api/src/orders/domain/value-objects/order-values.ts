// Máquina del pedido (D6): de tránsito (RESERVING, CONFIRMING), estables (RESERVED, PAID, CANCELLED,
// EXPIRED, REJECTED); finales PAID, CANCELLED y REJECTED.
export const ORDER_STATUSES = [
  'RESERVING',
  'RESERVED',
  'CONFIRMING',
  'PAID',
  'CANCELLED',
  'EXPIRED',
  'REJECTED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// Estados en los que el pedido todavía espera algo: la conciliación periódica solo recorre estos.
export const OPEN_STATUSES = ['RESERVING', 'RESERVED', 'CONFIRMING'] as const;

export const ORDER_SOURCES = ['AGENT', 'STAFF', 'WEB'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

// `TERMINAL` solo lo pone el equipo en un pedido que ya existe (D1): no se pide al crear.
export const DELIVERY_MODES = ['DELIVERY', 'PICKUP', 'TERMINAL'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

// Las modalidades que se aceptan al crear un pedido, y lo que valida `order-request.ts` (D1).
export const REQUEST_MODES = ['DELIVERY', 'PICKUP'] as const;
export type RequestMode = (typeof REQUEST_MODES)[number];

// El paso de entrega de un pedido, aparte de su estado: solo sale de PENDING con el pedido PAID.
// `RETURNED` es el cierre con devolución: un paso final, no un estado del pedido (D1).
export const DELIVERY_STATUSES = ['PENDING', 'PREPARED', 'SENT', 'DELIVERED', 'RETURNED'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

// Los pasos desde los que se puede volver uno atrás (D1).
export const STEP_BACK_FROM = ['PREPARED', 'SENT', 'DELIVERED'] as const;
export type StepBackFrom = (typeof STEP_BACK_FROM)[number];

// Tipos de problema abierto en un pedido por entregar.
export const PROBLEM_KINDS = ['PAIR_MISSING', 'PAIR_DAMAGED', 'NOT_RECEIVED', 'OTHER'] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

// Motivos de cierre con devolución.
export const RETURN_REASONS = [
  'PAIR_MISSING',
  'PAIR_DAMAGED',
  'NOT_DELIVERED',
  'CUSTOMER_DECLINED',
  'OTHER',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

// Las clases de anotación del historial de entrega (D2). El pago no es una: lo lee el lector.
export const DELIVERY_LOG_KINDS = [
  'PREPARED',
  'SENT',
  'DELIVERED',
  'STEP_BACK',
  'DELIVERY_CHANGED',
  'PROBLEM',
  'PROBLEM_SOLVED',
  'RETURNED',
  // Cada cambio de una devolución (D4): se abre, se registra, se corrige o se quita.
  'REFUND_DUE',
  'REFUND_DONE',
  'REFUND_BACK',
  'REFUND_VOID',
] as const;
export type DeliveryLogKind = (typeof DELIVERY_LOG_KINDS)[number];

// Estado de la reserva de una línea, visto desde el pedido (D6 «Líneas»).
export const LINE_STATUSES = [
  'REQUESTED',
  'ACTIVE',
  'SOLD',
  'RELEASED',
  'EXPIRED',
  'REJECTED',
] as const;
export type LineStatus = (typeof LINE_STATUSES)[number];

// Motivos de un caso abierto (D6 «Caso abierto y su ciclo de vida»).
export const ATTENTION_REASONS = [
  'PAYMENT_TO_CONFIRM',
  'LATE_PAYMENT_NO_STOCK',
  'SALE_NOT_APPLIED',
  'STOCK_PROCESSING_FAILED',
  'RESERVING_TIMEOUT',
  'EXPIRED_WITH_PAYMENT',
  'SALE_AFTER_CLOSE',
  'CANCELLED_WITH_PAYMENT',
  'PAYMENT_ON_CLOSED_ORDER',
] as const;
export type AttentionReason = (typeof ATTENTION_REASONS)[number];

// Motivos por los que un pedido pasa a EXPIRED (el `reason` de `order.expired`).
export const EXPIRE_REASONS = [
  'TTL',
  'SALE_NOT_APPLIED',
  'LATE_PAYMENT_NO_STOCK',
  'STOCK_PROCESSING_FAILED',
  'RESERVING_TIMEOUT',
] as const;
export type ExpireReason = (typeof EXPIRE_REASONS)[number];

// Motivo de rechazo de una línea y del pedido REJECTED (el de la primera línea rechazada).
export const ORDER_REJECT_REASONS = [
  'INSUFFICIENT_STOCK',
  'PROCESSING_FAILED',
  'LINE_ALREADY_HELD',
] as const;
export type OrderRejectReason = (typeof ORDER_REJECT_REASONS)[number];

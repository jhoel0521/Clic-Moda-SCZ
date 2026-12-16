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

export const DELIVERY_MODES = ['DELIVERY', 'PICKUP'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

// El paso de entrega de un pedido, aparte de su estado: solo sale de PENDING con el pedido PAID.
export const DELIVERY_STATUSES = ['PENDING', 'PREPARED', 'DELIVERED'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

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

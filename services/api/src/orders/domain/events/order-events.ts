import type { AttentionReason, ExpireReason, OrderStatus } from '../value-objects/order-values.js';

export const ORDER_PLACED = 'order.placed';
export const ORDER_RESERVED = 'order.reserved';
export const ORDER_PAYMENT_CONFIRMED = 'order.payment_confirmed';
export const ORDER_PAID = 'order.paid';
export const ORDER_CANCELLED = 'order.cancelled';
export const ORDER_REJECTED = 'order.rejected';
export const ORDER_EXPIRED = 'order.expired';
export const ORDER_ATTENTION_REQUIRED = 'order.attention_required';

export type OrderEventType =
  | typeof ORDER_PLACED
  | typeof ORDER_RESERVED
  | typeof ORDER_PAYMENT_CONFIRMED
  | typeof ORDER_PAID
  | typeof ORDER_CANCELLED
  | typeof ORDER_REJECTED
  | typeof ORDER_EXPIRED
  | typeof ORDER_ATTENTION_REQUIRED;

// Lo común a todo evento del pedido. A propósito no lleva teléfono ni nombres (D6, eventos del pedido).
export interface OrderEventFields {
  orderId: string;
  number: number;
  customerId: string;
  attempt: number;
  status: OrderStatus;
}

// Una reserva que inventario tiene que liberar.
export interface ReservationRef {
  reservationId: string;
  variantId: string;
  units: number;
}

// Una reserva con su línea: las que se piden (`order.placed`) o se venden (`order.payment_confirmed`).
export interface LineRef extends ReservationRef {
  lineNo: number;
}

export type OrderPlacedPayload = OrderEventFields & { lines: LineRef[]; release: ReservationRef[] };
export type OrderPaymentConfirmedPayload = OrderEventFields & {
  lines: LineRef[];
  confirmedBy: string;
};
export type OrderReleasePayload = OrderEventFields & { release: ReservationRef[] };
export type OrderExpiredPayload = OrderReleasePayload & { reason: ExpireReason };
export type OrderAttentionPayload = OrderEventFields & { reason: AttentionReason };

// Hecho consumado sobre un pedido; el agregado es el propio pedido.
abstract class AbstractOrderEvent<Payload extends OrderEventFields> {
  abstract readonly type: OrderEventType;

  protected constructor(
    protected readonly fields: OrderEventFields,
    readonly occurredAt: Date
  ) {}

  get aggregateId(): string {
    return this.fields.orderId;
  }

  abstract toPayload(): Payload;
}

const copyFields = (fields: OrderEventFields): OrderEventFields => ({ ...fields });
const copyRefs = <T extends ReservationRef>(refs: readonly T[]): T[] =>
  refs.map((ref) => ({ ...ref }));

export class OrderPlaced extends AbstractOrderEvent<OrderPlacedPayload> {
  readonly type = ORDER_PLACED;

  constructor(
    fields: OrderEventFields,
    private readonly lines: readonly LineRef[],
    private readonly release: readonly ReservationRef[],
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderPlacedPayload {
    const { lines, release } = this;
    return { ...copyFields(this.fields), lines: copyRefs(lines), release: copyRefs(release) };
  }
}

export class OrderReserved extends AbstractOrderEvent<OrderEventFields> {
  readonly type = ORDER_RESERVED;

  constructor(fields: OrderEventFields, occurredAt: Date) {
    super(fields, occurredAt);
  }

  toPayload(): OrderEventFields {
    return copyFields(this.fields);
  }
}

export class OrderPaymentConfirmed extends AbstractOrderEvent<OrderPaymentConfirmedPayload> {
  readonly type = ORDER_PAYMENT_CONFIRMED;

  constructor(
    fields: OrderEventFields,
    private readonly lines: readonly LineRef[],
    private readonly confirmedBy: string,
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderPaymentConfirmedPayload {
    const { confirmedBy } = this;
    return { ...copyFields(this.fields), lines: copyRefs(this.lines), confirmedBy };
  }
}

// Sin `release`: con todas las líneas vendidas no queda nada que liberar.
export class OrderPaid extends AbstractOrderEvent<OrderEventFields> {
  readonly type = ORDER_PAID;

  constructor(fields: OrderEventFields, occurredAt: Date) {
    super(fields, occurredAt);
  }

  toPayload(): OrderEventFields {
    return copyFields(this.fields);
  }
}

export class OrderCancelled extends AbstractOrderEvent<OrderReleasePayload> {
  readonly type = ORDER_CANCELLED;

  constructor(
    fields: OrderEventFields,
    private readonly release: readonly ReservationRef[],
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderReleasePayload {
    return { ...copyFields(this.fields), release: copyRefs(this.release) };
  }
}

export class OrderRejected extends AbstractOrderEvent<OrderReleasePayload> {
  readonly type = ORDER_REJECTED;

  constructor(
    fields: OrderEventFields,
    private readonly release: readonly ReservationRef[],
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderReleasePayload {
    return { ...copyFields(this.fields), release: copyRefs(this.release) };
  }
}

export class OrderExpired extends AbstractOrderEvent<OrderExpiredPayload> {
  readonly type = ORDER_EXPIRED;

  constructor(
    fields: OrderEventFields,
    private readonly release: readonly ReservationRef[],
    private readonly reason: ExpireReason,
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderExpiredPayload {
    const { reason } = this;
    return { ...copyFields(this.fields), release: copyRefs(this.release), reason };
  }
}

export class OrderAttentionRequired extends AbstractOrderEvent<OrderAttentionPayload> {
  readonly type = ORDER_ATTENTION_REQUIRED;

  constructor(
    fields: OrderEventFields,
    private readonly reason: AttentionReason,
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderAttentionPayload {
    return { ...copyFields(this.fields), reason: this.reason };
  }
}

export type OrderEvent =
  | OrderPlaced
  | OrderReserved
  | OrderPaymentConfirmed
  | OrderPaid
  | OrderCancelled
  | OrderRejected
  | OrderExpired
  | OrderAttentionRequired;

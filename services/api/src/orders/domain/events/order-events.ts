import type { AttentionReason, ExpireReason, OrderStatus } from '../value-objects/order-values.js';

export const ORDER_PLACED = 'order.placed';
export const ORDER_RESERVED = 'order.reserved';
export const ORDER_PAYMENT_CONFIRMED = 'order.payment_confirmed';
export const ORDER_PAID = 'order.paid';
export const ORDER_CANCELLED = 'order.cancelled';
export const ORDER_REJECTED = 'order.rejected';
export const ORDER_EXPIRED = 'order.expired';
export const ORDER_ATTENTION_REQUIRED = 'order.attention_required';
export const ORDER_RETURNED = 'order.returned';
export const ORDER_PAIRS_RETURNED = 'order.pairs_returned';

export type OrderEventType =
  | typeof ORDER_PLACED
  | typeof ORDER_RESERVED
  | typeof ORDER_PAYMENT_CONFIRMED
  | typeof ORDER_PAID
  | typeof ORDER_CANCELLED
  | typeof ORDER_REJECTED
  | typeof ORDER_EXPIRED
  | typeof ORDER_ATTENTION_REQUIRED
  | typeof ORDER_RETURNED
  | typeof ORDER_PAIRS_RETURNED;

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

// Un par que vuelve a la venta al cerrar con devolución: la línea, su variante y las unidades.
export interface ReturnedLine {
  lineNo: number;
  variantId: string;
  units: number;
}
export type OrderReturnedPayload = OrderEventFields & {
  returnedBy: string;
  lines: ReturnedLine[];
};
// Los pares que vuelven a la venta con una devolución `PAIRS` (D5): su número y quién la abrió.
export type OrderPairsReturnedPayload = OrderReturnedPayload & { refundNo: number };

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

// Cierre con devolución (D6). A propósito sin dirección, ciudad, teléfono, notas ni guía: solo quién
// lo cerró y los pares que vuelven a la venta.
export class OrderReturned extends AbstractOrderEvent<OrderReturnedPayload> {
  readonly type = ORDER_RETURNED;

  constructor(
    fields: OrderEventFields,
    private readonly returnedBy: string,
    private readonly lines: readonly ReturnedLine[],
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderReturnedPayload {
    const { returnedBy } = this;
    const lines = this.lines.map((line) => ({ ...line }));
    return { ...copyFields(this.fields), returnedBy, lines };
  }
}

// Pares que vuelven a la venta al abrir una devolución `PAIRS` (D5). Es un evento propio porque
// `order.returned` significa «el pedido se cerró». Solo quién abrió la devolución y los pares con
// `restock`: sin notas, medio, motivo ni datos de la clienta.
export class OrderPairsReturned extends AbstractOrderEvent<OrderPairsReturnedPayload> {
  readonly type = ORDER_PAIRS_RETURNED;

  constructor(
    fields: OrderEventFields,
    private readonly refundNo: number,
    private readonly returnedBy: string,
    private readonly lines: readonly ReturnedLine[],
    occurredAt: Date
  ) {
    super(fields, occurredAt);
  }

  toPayload(): OrderPairsReturnedPayload {
    const { refundNo, returnedBy } = this;
    const lines = this.lines.map((line) => ({ ...line }));
    return { ...copyFields(this.fields), refundNo, returnedBy, lines };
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
  | OrderAttentionRequired
  | OrderReturned
  | OrderPairsReturned;

import type { RejectReason } from '../value-objects/command-values.js';
import type { ReservationStatus } from '../value-objects/reservation-values.js';

export const RESERVATION_ACTIVATED = 'reservation.activated';
export const RESERVATION_REJECTED = 'reservation.rejected';
export const RESERVATION_RELEASED = 'reservation.released';
export const RESERVATION_EXPIRED = 'reservation.expired';
export const RESERVATION_SOLD = 'reservation.sold';
export const RESERVATION_SALE_REJECTED = 'reservation.sale_rejected';

export type ReservationEventType =
  | typeof RESERVATION_ACTIVATED
  | typeof RESERVATION_REJECTED
  | typeof RESERVATION_RELEASED
  | typeof RESERVATION_EXPIRED
  | typeof RESERVATION_SOLD
  | typeof RESERVATION_SALE_REJECTED;

// Lo ÚNICO que viaja en el evento. A propósito no lleva datos de personas.
export interface ReservationEventPayload {
  reservationId: string;
  holderRef: string;
  lineNo: number;
  variantId: string;
  units: number;
  status: ReservationStatus;
  availableAfter: number;
  reason: RejectReason | null;
  occurredAt: string;
}

export interface ReservationEventInput {
  reservationId: string;
  holderRef: string;
  lineNo: number;
  variantId: string;
  units: number;
  status: ReservationStatus;
}

// Hecho consumado sobre una reserva. Para el pedido es solo un aviso: decide con el estado que lee.
export abstract class ReservationEvent {
  protected constructor(
    readonly type: ReservationEventType,
    private readonly payload: ReservationEventPayload
  ) {}

  protected static payloadOf(
    input: ReservationEventInput,
    availableAfter: number,
    occurredAt: Date,
    reason: RejectReason | null
  ): ReservationEventPayload {
    return {
      reservationId: input.reservationId,
      holderRef: input.holderRef,
      lineNo: input.lineNo,
      variantId: input.variantId,
      units: input.units,
      status: input.status,
      availableAfter,
      reason,
      occurredAt: occurredAt.toISOString(),
    };
  }

  get aggregateId(): string {
    return this.payload.reservationId;
  }

  get occurredAt(): Date {
    return new Date(this.payload.occurredAt);
  }

  toPayload(): ReservationEventPayload {
    return { ...this.payload };
  }
}

export class ReservationActivated extends ReservationEvent {
  static of(
    input: ReservationEventInput,
    availableAfter: number,
    occurredAt: Date,
    reason: RejectReason | null = null
  ): ReservationActivated {
    const payload = ReservationEvent.payloadOf(input, availableAfter, occurredAt, reason);
    return new ReservationActivated(RESERVATION_ACTIVATED, payload);
  }
}

export class ReservationRejected extends ReservationEvent {
  static of(
    input: ReservationEventInput,
    availableAfter: number,
    occurredAt: Date,
    reason: RejectReason | null = null
  ): ReservationRejected {
    const payload = ReservationEvent.payloadOf(input, availableAfter, occurredAt, reason);
    return new ReservationRejected(RESERVATION_REJECTED, payload);
  }
}

export class ReservationReleased extends ReservationEvent {
  static of(
    input: ReservationEventInput,
    availableAfter: number,
    occurredAt: Date,
    reason: RejectReason | null = null
  ): ReservationReleased {
    const payload = ReservationEvent.payloadOf(input, availableAfter, occurredAt, reason);
    return new ReservationReleased(RESERVATION_RELEASED, payload);
  }
}

export class ReservationExpired extends ReservationEvent {
  static of(
    input: ReservationEventInput,
    availableAfter: number,
    occurredAt: Date,
    reason: RejectReason | null = null
  ): ReservationExpired {
    const payload = ReservationEvent.payloadOf(input, availableAfter, occurredAt, reason);
    return new ReservationExpired(RESERVATION_EXPIRED, payload);
  }
}

export class ReservationSold extends ReservationEvent {
  static of(
    input: ReservationEventInput,
    availableAfter: number,
    occurredAt: Date,
    reason: RejectReason | null = null
  ): ReservationSold {
    const payload = ReservationEvent.payloadOf(input, availableAfter, occurredAt, reason);
    return new ReservationSold(RESERVATION_SOLD, payload);
  }
}

export class ReservationSaleRejected extends ReservationEvent {
  static of(
    input: ReservationEventInput,
    availableAfter: number,
    occurredAt: Date,
    reason: RejectReason | null = null
  ): ReservationSaleRejected {
    const payload = ReservationEvent.payloadOf(input, availableAfter, occurredAt, reason);
    return new ReservationSaleRejected(RESERVATION_SALE_REJECTED, payload);
  }
}

import { IllegalReservationTransitionError } from '../errors/inventory.errors.js';
import type { HolderRef } from '../value-objects/reservation-values.js';
import type { ReservationId, VariantId } from '../value-objects/ids.vo.js';
import {
  EXPIRE_RETRY_SECONDS,
  type ReservationRejectReason,
  type ReservationStatus,
} from '../value-objects/reservation-values.js';

export interface StockReservationProps {
  id: ReservationId;
  holderRef: HolderRef | null;
  lineNo: number | null;
  variantId: VariantId;
  units: number;
  status: ReservationStatus;
  rejectReason: ReservationRejectReason | null;
  saleFailed: boolean;
  expireAttempts: number;
  expireRetryAt: Date | null;
  expiresAt: Date | null;
  frozenUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
}

export interface ReservationInput {
  id: ReservationId;
  holderRef: HolderRef;
  lineNo: number;
  variantId: VariantId;
  units: number;
}

type BaseInput = Pick<StockReservationProps, 'id' | 'holderRef' | 'lineNo' | 'variantId' | 'units'>;

const after = (now: Date, seconds: number): Date => new Date(now.getTime() + seconds * 1000);

// Reserva de stock: unidades de una variante apartadas para una línea de un pedido (D2, D3, D5).
// Viva = ACTIVE o FROZEN; los cuatro finales (SOLD, RELEASED, EXPIRED, REJECTED) no cambian.
export class StockReservation {
  private constructor(private props: StockReservationProps) {}

  static restore(props: StockReservationProps): StockReservation {
    return new StockReservation({ ...props });
  }

  private static base(
    input: BaseInput,
    status: ReservationStatus,
    now: Date
  ): StockReservationProps {
    return {
      ...input,
      status,
      rejectReason: null,
      saleFailed: false,
      expireAttempts: 0,
      expireRetryAt: null,
      expiresAt: null,
      frozenUntil: null,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    };
  }

  static activate(input: ReservationInput, now: Date, ttlSeconds: number): StockReservation {
    const props = StockReservation.base(input, 'ACTIVE', now);
    return new StockReservation({ ...props, expiresAt: after(now, ttlSeconds) });
  }

  static rejected(
    input: ReservationInput,
    reason: ReservationRejectReason,
    now: Date
  ): StockReservation {
    const props = StockReservation.base(input, 'REJECTED', now);
    return new StockReservation({ ...props, rejectReason: reason, resolvedAt: now });
  }

  // Cierre previo: un RELEASE llegó antes que su RESERVE y deja la reserva cerrada sin unidades.
  static preClosed(id: ReservationId, variantId: VariantId, now: Date): StockReservation {
    const input = { id, holderRef: null, lineNo: null, variantId, units: 0 };
    const props = StockReservation.base(input, 'RELEASED', now);
    return new StockReservation({ ...props, resolvedAt: now });
  }

  get isLive(): boolean {
    return this.props.status === 'ACTIVE' || this.props.status === 'FROZEN';
  }

  // Cuándo vence: `expiresAt` si está ACTIVE, `frozenUntil` si está FROZEN.
  dueAt(): Date | null {
    if (this.props.status === 'ACTIVE') return this.props.expiresAt;
    if (this.props.status === 'FROZEN') return this.props.frozenUntil;
    return null;
  }

  isDue(now: Date): boolean {
    const due = this.dueAt();
    return due !== null && due.getTime() <= now.getTime();
  }

  canFreeze(now: Date): boolean {
    const due = this.dueAt();
    return this.isLive && due !== null && due.getTime() > now.getTime();
  }

  freeze(now: Date, holdSeconds: number): void {
    if (!this.canFreeze(now))
      throw new IllegalReservationTransitionError(this.props.status, 'FROZEN');
    if (this.props.status === 'FROZEN') return;
    this.props = {
      ...this.props,
      status: 'FROZEN',
      frozenUntil: after(now, holdSeconds),
      expireAttempts: 0,
      expireRetryAt: null,
      updatedAt: now,
    };
  }

  // Avanza la generación del vencimiento (D4) solo si la clave aún corresponde al vencimiento vigente.
  advanceExpiry(dueAtMs: number, generation: number, resolvedAt: Date): boolean {
    const current = this.dueAt()?.getTime();
    if (!this.isLive || current !== dueAtMs || this.props.expireAttempts !== generation)
      return false;
    this.props = {
      ...this.props,
      expireAttempts: generation + 1,
      expireRetryAt: after(resolvedAt, EXPIRE_RETRY_SECONDS),
      updatedAt: resolvedAt,
    };
    return true;
  }

  // Un SELL agotó sus reintentos (D2): queda anotado en la reserva viva.
  markSaleFailed(now: Date): boolean {
    if (!this.isLive) return false;
    this.props = { ...this.props, saleFailed: true, updatedAt: now };
    return true;
  }

  close(status: 'SOLD' | 'RELEASED' | 'EXPIRED', now: Date): void {
    if (!this.isLive) throw new IllegalReservationTransitionError(this.props.status, status);
    this.props = { ...this.props, status, resolvedAt: now, updatedAt: now };
  }

  get snapshot(): Readonly<StockReservationProps> {
    return this.props;
  }

  get id(): ReservationId {
    return this.props.id;
  }

  get holderRef(): HolderRef | null {
    return this.props.holderRef;
  }

  get lineNo(): number | null {
    return this.props.lineNo;
  }

  get variantId(): VariantId {
    return this.props.variantId;
  }

  get units(): number {
    return this.props.units;
  }

  get status(): ReservationStatus {
    return this.props.status;
  }

  get rejectReason(): ReservationRejectReason | null {
    return this.props.rejectReason;
  }

  get saleFailed(): boolean {
    return this.props.saleFailed;
  }

  get expireAttempts(): number {
    return this.props.expireAttempts;
  }

  get expireRetryAt(): Date | null {
    return this.props.expireRetryAt;
  }

  get expiresAt(): Date | null {
    return this.props.expiresAt;
  }

  get frozenUntil(): Date | null {
    return this.props.frozenUntil;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  get resolvedAt(): Date | null {
    return this.props.resolvedAt;
  }
}

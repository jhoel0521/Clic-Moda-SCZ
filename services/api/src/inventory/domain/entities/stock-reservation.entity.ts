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
  // «En cobro» (admin-orders-crm D3): la primera vez que una persona la tomó y la prórroga por adjunto
  // ya usada. Ausentes (o nulos) en una reserva que nunca se tomó.
  heldSince?: Date | null;
  attachmentExtendedAt?: Date | null;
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

  // Cuándo vence: `expiresAt` si está ACTIVE. Una FROZEN no vence: no tiene plazo (D1).
  dueAt(): Date | null {
    return this.props.status === 'ACTIVE' ? this.props.expiresAt : null;
  }

  isDue(now: Date): boolean {
    const due = this.dueAt();
    return due !== null && due.getTime() <= now.getTime();
  }

  // Solo una ACTIVE que todavía no venció se puede alargar: una vencida no revive (D3).
  private canExtend(now: Date): boolean {
    return this.props.status === 'ACTIVE' && !this.isDue(now) && this.props.expiresAt !== null;
  }

  // Una persona la toma para cobrar: el vencimiento sube hasta `primera toma + tope`, nunca baja, y el
  // tope no se corre por tomar otra vez. Devuelve si la reserva estaba vigente.
  holdForCollection(now: Date, capSeconds: number): boolean {
    if (!this.canExtend(now)) return false;
    const heldSince = this.props.heldSince ?? now;
    const cap = after(heldSince, capSeconds);
    const expiresAt = (this.props.expiresAt as Date) > cap ? this.props.expiresAt : cap;
    this.props = { ...this.props, heldSince, expiresAt, updatedAt: now };
    return true;
  }

  // El caso se devolvió o se cerró: la reserva que se tomó vuelve al plazo normal desde ahora, sin
  // pasar nunca del que tenía ni vencer en el acto. Devuelve si estaba tomada y vigente.
  releaseCollectionHold(now: Date, ttlSeconds: number): boolean {
    if (!this.canExtend(now) || !this.props.heldSince) return false;
    const normal = after(now, ttlSeconds);
    const expiresAt = (this.props.expiresAt as Date) < normal ? this.props.expiresAt : normal;
    this.props = { ...this.props, expiresAt, updatedAt: now };
    return true;
  }

  // Un adjunto suma una prórroga corta, una sola vez por reserva. Si ya la tomaron, no pasa de
  // `primera toma + capSeconds`; en el tope no cambia nada y no gasta la prórroga. Nunca acorta el plazo.
  // Devuelve si la sumó.
  extendForAttachment(now: Date, seconds: number, capSeconds: number): boolean {
    if (!this.canExtend(now) || this.props.attachmentExtendedAt) return false;
    const current = this.props.expiresAt as Date;
    const wanted = after(current, seconds);
    const limit = this.props.heldSince ? after(this.props.heldSince, capSeconds) : null;
    const expiresAt = limit && limit < wanted ? limit : wanted;
    if (expiresAt <= current) return false;
    this.props = { ...this.props, expiresAt, attachmentExtendedAt: now, updatedAt: now };
    return true;
  }

  // Una ACTIVE que no venció, o cualquier FROZEN (también la de antes con un plazo ya pasado).
  canFreeze(now: Date): boolean {
    if (this.props.status === 'FROZEN') return true;
    const due = this.dueAt();
    return this.props.status === 'ACTIVE' && due !== null && due.getTime() > now.getTime();
  }

  // Congelar no fija plazo: la reserva se queda hasta que se vende o se libera (D1).
  freeze(now: Date): void {
    if (!this.canFreeze(now))
      throw new IllegalReservationTransitionError(this.props.status, 'FROZEN');
    if (this.props.status === 'FROZEN') return;
    this.props = {
      ...this.props,
      status: 'FROZEN',
      frozenUntil: null,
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
  get heldSince(): Date | null {
    return this.props.heldSince ?? null;
  }
  get attachmentExtendedAt(): Date | null {
    return this.props.attachmentExtendedAt ?? null;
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

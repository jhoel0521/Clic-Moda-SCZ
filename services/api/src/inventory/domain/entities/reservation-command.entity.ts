import { createHash } from 'node:crypto';
import { IllegalCommandTransitionError } from '../errors/inventory.errors.js';
import type {
  CommandStatus,
  RejectReason,
  ReservationCommandType,
} from '../value-objects/command-values.js';
import { expireKey } from '../value-objects/expire-key.js';
import {
  CommandId,
  type MovementId,
  type ReservationId,
  type VariantId,
} from '../value-objects/ids.vo.js';
import type { HolderRef } from '../value-objects/reservation-values.js';
import { IdempotencyKey, Operator, Quantity, Reason } from '../value-objects/stock-values.vo.js';
import { TypeCode } from '../value-objects/type-values.vo.js';

export interface ReservationCommandProps {
  id: CommandId;
  seq: number | null; // orden de llegada; lo asigna la cola al aceptar
  reservationId: ReservationId;
  variantId: VariantId;
  type: ReservationCommandType;
  holderRef: HolderRef | null;
  lineNo: number | null;
  units: Quantity;
  reason: Reason;
  operator: Operator;
  typeCode: TypeCode | null;
  idempotencyKey: IdempotencyKey;
  requestHash: string;
  status: CommandStatus;
  rejectReason: RejectReason | null;
  attempts: number;
  availableAt: Date;
  acceptedAt: Date;
  resolvedAt: Date | null;
  movementId: MovementId | null;
}

interface Target {
  reservationId: ReservationId;
  variantId: VariantId;
  units: number;
}

interface Draft {
  type: ReservationCommandType;
  target: Target;
  key: string;
  reason: string;
  operator: string;
  typeCode?: TypeCode;
  holderRef?: HolderRef;
  lineNo?: number;
}

// Huella del contenido: clave, unidades y variante (D2 «Columnas obligatorias compartidas»).
const hashOf = (key: string, units: number, variantId: string): string =>
  createHash('sha256')
    .update(JSON.stringify([key, units, variantId]))
    .digest('hex');

// Comando de reserva (RESERVE, RELEASE, EXPIRE, SELL). Comparte la tabla y la cola con `StockCommand`.
// Máquina de estados: PENDING → APPLIED | REJECTED; los dos finales son inmutables.
export class ReservationCommand {
  private constructor(private props: ReservationCommandProps) {}

  private static draft(draft: Draft, now: Date): ReservationCommand {
    const { target } = draft;
    return new ReservationCommand({
      id: CommandId.generate(),
      seq: null,
      reservationId: target.reservationId,
      variantId: target.variantId,
      type: draft.type,
      holderRef: draft.holderRef ?? null,
      lineNo: draft.lineNo ?? null,
      units: Quantity.positive(target.units),
      reason: Reason.of(draft.reason),
      operator: Operator.of(draft.operator),
      typeCode: draft.typeCode ?? null,
      idempotencyKey: IdempotencyKey.of(draft.key),
      requestHash: hashOf(draft.key, target.units, target.variantId.value),
      status: 'PENDING',
      rejectReason: null,
      attempts: 0,
      availableAt: now,
      acceptedAt: now,
      resolvedAt: null,
      movementId: null,
    });
  }

  static reserve(
    input: Target & { holderRef: HolderRef; lineNo: number },
    now: Date
  ): ReservationCommand {
    const { holderRef, lineNo, ...target } = input;
    const key = `RESERVE:${target.reservationId.value}`;
    const draft = {
      type: 'RESERVE' as const,
      target,
      key,
      reason: 'Reserva',
      operator: 'system:orders',
    };
    return ReservationCommand.draft({ ...draft, holderRef, lineNo }, now);
  }

  static release(input: Target, now: Date): ReservationCommand {
    const key = `RELEASE:${input.reservationId.value}`;
    const reason = 'Liberación de reserva';
    return ReservationCommand.draft(
      { type: 'RELEASE', target: input, key, reason, operator: 'system:orders' },
      now
    );
  }

  static expire(
    input: Target & { dueAt: Date; generation: number },
    now: Date
  ): ReservationCommand {
    const { dueAt, generation, ...target } = input;
    const key = expireKey(target.reservationId.value, dueAt, generation);
    const reason = 'Vencimiento de reserva';
    return ReservationCommand.draft(
      { type: 'EXPIRE', target, key, reason, operator: 'system:sweeper' },
      now
    );
  }

  static sell(
    input: Target & { orderNumber: string; confirmedBy: string },
    now: Date
  ): ReservationCommand {
    const { orderNumber, confirmedBy, ...target } = input;
    return ReservationCommand.draft(
      {
        type: 'SELL',
        target,
        key: `SELL:${target.reservationId.value}`,
        reason: `Venta pedido ${orderNumber}`,
        operator: confirmedBy,
        typeCode: TypeCode.of('SALE'),
      },
      now
    );
  }

  static restore(props: ReservationCommandProps): ReservationCommand {
    return new ReservationCommand({ ...props });
  }

  apply(movementId: MovementId | null, now: Date): void {
    this.assertPending('APPLIED');
    this.props = { ...this.props, status: 'APPLIED', movementId, resolvedAt: now };
  }

  reject(reason: RejectReason, now: Date): void {
    this.assertPending('REJECTED');
    this.props = { ...this.props, status: 'REJECTED', rejectReason: reason, resolvedAt: now };
  }

  // Un intento de procesamiento que falló: sigue PENDING y espera hasta `retryAt`.
  scheduleRetry(attempts: number, retryAt: Date): void {
    this.assertPending('PENDING');
    this.props = { ...this.props, attempts, availableAt: retryAt };
  }

  private assertPending(to: CommandStatus): void {
    if (this.props.status !== 'PENDING')
      throw new IllegalCommandTransitionError(this.props.status, to);
  }

  get snapshot(): Readonly<ReservationCommandProps> {
    return this.props;
  }

  get id(): CommandId {
    return this.props.id;
  }

  get seq(): number | null {
    return this.props.seq;
  }

  get reservationId(): ReservationId {
    return this.props.reservationId;
  }

  get variantId(): VariantId {
    return this.props.variantId;
  }

  get type(): ReservationCommandType {
    return this.props.type;
  }

  get holderRef(): HolderRef | null {
    return this.props.holderRef;
  }

  get lineNo(): number | null {
    return this.props.lineNo;
  }

  get units(): Quantity {
    return this.props.units;
  }

  get reason(): Reason {
    return this.props.reason;
  }

  get operator(): Operator {
    return this.props.operator;
  }

  get typeCode(): TypeCode | null {
    return this.props.typeCode;
  }

  get idempotencyKey(): IdempotencyKey {
    return this.props.idempotencyKey;
  }

  get requestHash(): string {
    return this.props.requestHash;
  }

  get status(): CommandStatus {
    return this.props.status;
  }

  get rejectReason(): RejectReason | null {
    return this.props.rejectReason;
  }

  get attempts(): number {
    return this.props.attempts;
  }

  get availableAt(): Date {
    return this.props.availableAt;
  }

  get acceptedAt(): Date {
    return this.props.acceptedAt;
  }

  get resolvedAt(): Date | null {
    return this.props.resolvedAt;
  }

  get movementId(): MovementId | null {
    return this.props.movementId;
  }
}

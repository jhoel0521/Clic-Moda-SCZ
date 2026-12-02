import { ValueObject } from '../../../shared/domain/value-object.js';
import { InvalidHolderRefError, InvalidLineNoError } from '../errors/inventory.errors.js';

// Máquina de la reserva (D5): viva (ACTIVE, FROZEN) o cerrada (SOLD, RELEASED, EXPIRED, REJECTED).
export const RESERVATION_STATUSES = [
  'ACTIVE',
  'FROZEN',
  'SOLD',
  'RELEASED',
  'EXPIRED',
  'REJECTED',
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

// Motivos por los que una reserva queda REJECTED.
export type ReservationRejectReason =
  'INSUFFICIENT_STOCK' | 'LINE_ALREADY_HELD' | 'PROCESSING_FAILED';

// Espera entre un intento de vencimiento y el siguiente (D4 «Avanzar la generación»).
export const EXPIRE_RETRY_SECONDS = 60;

// Quién tiene la reserva (el pedido, por su referencia de titular). Cabe en `varchar(64)`.
export class HolderRef extends ValueObject<{ value: string }> {
  static of(raw: string): HolderRef {
    const value = raw.trim();
    if (value.length < 1 || value.length > 64) throw new InvalidHolderRefError();
    return new HolderRef({ value });
  }

  get value(): string {
    return this.props.value;
  }
}

// Número de línea del pedido: cabe en `smallint`.
export function assertLineNo(n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > 32767) throw new InvalidLineNoError();
  return n;
}

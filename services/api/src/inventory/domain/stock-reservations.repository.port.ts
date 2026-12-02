import type {
  ReservationRejectReason,
  ReservationStatus,
} from './value-objects/reservation-values.js';

// Una reserva viva que ya venció y espera su comando EXPIRE (D4).
export interface DueReservation {
  reservationId: string;
  variantId: string;
  units: number;
  dueAt: Date;
  generation: number;
}

// Las columnas de `ReservationSnapshot` (D3): lo que el pedido lee por titular.
export interface HolderReservationRow {
  reservationId: string;
  lineNo: number;
  status: ReservationStatus;
  rejectReason: ReservationRejectReason | null;
  expiresAt: Date | null;
  frozenUntil: Date | null;
  saleFailed: boolean;
}

export interface StockReservationsRepository {
  findDue(now: Date, limit: number): Promise<DueReservation[]>;
  freezeAll(
    holderRef: string,
    reservationIds: string[],
    now: Date,
    holdSeconds: number
  ): Promise<boolean>;
  deferExpiry(reservationId: string, until: Date): Promise<void>;
  findByHolder(holderRef: string): Promise<HolderReservationRow[]>;
  overdueCount(now: Date): Promise<number>;
}

// No se exporta fuera de `inventory`.
export const STOCK_RESERVATIONS_REPOSITORY = Symbol('StockReservationsRepository');

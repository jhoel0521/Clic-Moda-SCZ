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
  // Existe un SELL PENDING de la reserva: su venta sigue en camino.
  salePending: boolean;
}

export interface StockReservationsRepository {
  findDue(now: Date, limit: number): Promise<DueReservation[]>;
  // Todas o ninguna, sin plazo: una reserva congelada se queda hasta que se vende o se libera.
  freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean>;
  deferExpiry(reservationId: string, until: Date): Promise<void>;
  // «En cobro» (admin-orders-crm D3): escrituras directas sobre las reservas `ACTIVE` vigentes del titular
  // (una vencida, `FROZEN` o final no cambia). Cada una devuelve cuántas reservas cambió.
  // Alarga hasta `primera toma + capSeconds`; la primera toma queda guardada y el tope no se corre.
  holdForCollection(holderRef: string, now: Date, capSeconds: number): Promise<number>;
  // Las que se tomaron vuelven a `now + ttlSeconds` sin pasar del plazo que tenían.
  releaseCollectionHold(holderRef: string, now: Date, ttlSeconds: number): Promise<number>;
  // Suma `seconds` una sola vez por reserva. Si la tomaron, no pasa de `primera toma + capSeconds`; en el
  // tope no cambia nada y no gasta la prórroga.
  extendForAttachment(
    holderRef: string,
    now: Date,
    extension: { seconds: number; capSeconds: number }
  ): Promise<number>;
  findByHolder(holderRef: string): Promise<HolderReservationRow[]>;
  overdueCount(now: Date): Promise<number>;
}

// No se exporta fuera de `inventory`.
export const STOCK_RESERVATIONS_REPOSITORY = Symbol('StockReservationsRepository');

import type { OrderRejectReason } from './value-objects/order-values.js';

// Estado real de una reserva de inventario. `orders` no importa el dominio de otro contexto: repite
// aquí los seis valores que su puerto `OrderReservationsPort` le entrega.
export const SNAPSHOT_STATUSES = [
  'ACTIVE',
  'FROZEN',
  'SOLD',
  'RELEASED',
  'EXPIRED',
  'REJECTED',
] as const;
export type SnapshotStatus = (typeof SNAPSHOT_STATUSES)[number];

// Una reserva del titular tal como la lee el pedido para conciliar (D3, D6).
export interface ReservationSnapshot {
  reservationId: string;
  lineNo: number;
  status: SnapshotStatus;
  rejectReason: OrderRejectReason | null;
  expiresAt: Date | null;
  frozenUntil: Date | null;
  saleFailed: boolean;
  // Hay un SELL pendiente en la cola: su venta sigue en camino.
  salePending: boolean;
}

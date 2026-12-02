import type { ReservationCommand } from './entities/reservation-command.entity.js';
import { StockReservation } from './entities/stock-reservation.entity.js';
import type { StockLevel } from './entities/stock-level.entity.js';
import {
  RESERVATION_ACTIVATED,
  RESERVATION_EXPIRED,
  RESERVATION_RELEASED,
  RESERVATION_REJECTED,
  RESERVATION_SALE_REJECTED,
  RESERVATION_SOLD,
  type ReservationEventType,
} from './events/reservation-events.js';
import type { RejectReason } from './value-objects/command-values.js';
import type { ReservationRejectReason } from './value-objects/reservation-values.js';

export interface ReservationSettings {
  readonly ttlSeconds: number;
  readonly confirmHoldSeconds: number;
}

export interface ReservationState {
  reservation: StockReservation | null;
  lineHeld: boolean; // el titular ya tiene otra reserva ACTIVE, FROZEN o SOLD en esa línea
  level: StockLevel;
}

// `reservation` es la fila a guardar (nueva o cambiada); si `write` es NONE, la fila tal como está.
export interface ReservationDecision {
  outcome: 'APPLIED' | 'REJECTED';
  rejectReason: RejectReason | null;
  write: 'INSERT' | 'UPDATE' | 'NONE';
  reservation: StockReservation | null;
  reservedDelta: number;
  onHandDelta: number;
  fact: ReservationEventType | null;
}

const applied = (
  write: 'INSERT' | 'UPDATE',
  reservation: StockReservation,
  fact: ReservationEventType | null,
  deltas: { reservedDelta?: number; onHandDelta?: number } = {}
): ReservationDecision => ({
  outcome: 'APPLIED',
  rejectReason: null,
  write,
  reservation,
  reservedDelta: deltas.reservedDelta ?? 0,
  onHandDelta: deltas.onHandDelta ?? 0,
  fact,
});

const rejectedRow = (
  reservation: StockReservation,
  reason: ReservationRejectReason
): ReservationDecision => ({
  outcome: 'REJECTED',
  rejectReason: reason,
  write: 'INSERT',
  reservation,
  reservedDelta: 0,
  onHandDelta: 0,
  fact: RESERVATION_REJECTED,
});

const untouched = (
  state: ReservationState,
  reason: RejectReason,
  fact: ReservationEventType | null = null
): ReservationDecision => ({
  outcome: 'REJECTED',
  rejectReason: reason,
  write: 'NONE',
  reservation: state.reservation,
  reservedDelta: 0,
  onHandDelta: 0,
  fact,
});

// Copia la fila y la cierra: la política nunca muta `state.reservation`.
const closed = (
  row: StockReservation,
  status: 'SOLD' | 'RELEASED' | 'EXPIRED',
  now: Date
): StockReservation => {
  const copy = StockReservation.restore(row.snapshot);
  copy.close(status, now);
  return copy;
};

const reserveInput = (command: ReservationCommand) => ({
  id: command.reservationId,
  holderRef: command.holderRef!,
  lineNo: command.lineNo!,
  variantId: command.variantId,
  units: command.units.units,
});

// La línea ocupada se mira antes que el stock.
const rejectionFor = (units: number, state: ReservationState): ReservationRejectReason | null => {
  if (state.lineHeld) return 'LINE_ALREADY_HELD';
  return units > state.level.available ? 'INSUFFICIENT_STOCK' : null;
};

function decideReserve(
  command: ReservationCommand,
  state: ReservationState,
  now: Date,
  settings: ReservationSettings
): ReservationDecision {
  if (state.reservation) return untouched(state, 'NOT_APPLICABLE');
  const input = reserveInput(command);
  const reason = rejectionFor(input.units, state);
  if (reason) return rejectedRow(StockReservation.rejected(input, reason, now), reason);
  const row = StockReservation.activate(input, now, settings.ttlSeconds);
  return applied('INSERT', row, RESERVATION_ACTIVATED, { reservedDelta: input.units });
}

function decideRelease(
  command: ReservationCommand,
  state: ReservationState,
  now: Date
): ReservationDecision {
  const row = state.reservation;
  if (!row) {
    const preClosed = StockReservation.preClosed(command.reservationId, command.variantId, now);
    return applied('INSERT', preClosed, null);
  }
  if (!row.isLive) return untouched(state, 'NOT_APPLICABLE');
  const released = closed(row, 'RELEASED', now);
  return applied('UPDATE', released, RESERVATION_RELEASED, { reservedDelta: -row.units });
}

function decideExpire(state: ReservationState, now: Date): ReservationDecision {
  const row = state.reservation;
  if (!row?.isLive) return untouched(state, 'NOT_APPLICABLE');
  if (!row.isDue(now)) return untouched(state, 'NOT_DUE');
  const expired = closed(row, 'EXPIRED', now);
  return applied('UPDATE', expired, RESERVATION_EXPIRED, { reservedDelta: -row.units });
}

function decideSell(state: ReservationState, now: Date): ReservationDecision {
  const row = state.reservation;
  if (!row || row.status === 'SOLD') return untouched(state, 'NOT_APPLICABLE');
  if (!row.isLive) {
    // La fila de un cierre previo no tiene titular: no hay a quién publicarle la venta rechazada.
    return untouched(state, 'NOT_APPLICABLE', row.holderRef ? RESERVATION_SALE_REJECTED : null);
  }
  const sold = closed(row, 'SOLD', now);
  const deltas = { reservedDelta: -row.units, onHandDelta: -row.units };
  return applied('UPDATE', sold, RESERVATION_SOLD, deltas);
}

// Regla de negocio pura: la tabla «Efecto de cada comando» de D2. No toca nada ni muta sus entradas.
// RELEASE, EXPIRE y SELL usan las unidades de la fila de la reserva; solo RESERVE usa las del comando.
export const ReservationPolicy = {
  decide(
    command: ReservationCommand,
    state: ReservationState,
    now: Date,
    settings: ReservationSettings
  ): ReservationDecision {
    switch (command.type) {
      case 'RESERVE':
        return decideReserve(command, state, now, settings);
      case 'RELEASE':
        return decideRelease(command, state, now);
      case 'EXPIRE':
        return decideExpire(state, now);
      case 'SELL':
        return decideSell(state, now);
    }
  },
};

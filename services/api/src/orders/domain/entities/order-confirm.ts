import { OrderPaymentConfirmed, OrderPlaced, type LineRef } from '../events/order-events.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import type { OrderStatus } from '../value-objects/order-values.js';
import type { ConfirmStep, OrderProps } from './order.entity.js';
import type { OrderLine } from './order-line.js';
import { openUnusedOnce, unusedOf } from './order-refund.js';
import {
  emit,
  flagAttention,
  moveTo,
  releaseOf,
  unsoldLines,
  type Change,
} from './order-reconcile.js';

// Da el id de la reserva nueva de cada línea en un intento nuevo.
export type NewReservationIds = (lineNo: number) => string;

// Lo que comparten «Confirmar pago» y el intento nuevo: quién confirma, la lectura y la hora.
export interface ConfirmInput {
  by: string;
  snapshots: readonly ReservationSnapshot[];
  now: Date;
  newReservationIds: NewReservationIds;
  // El estado que la persona vio; si el pedido, ya conciliado, tiene otro, no se confirma nada.
  expectedStatus?: OrderStatus;
}

export type StepResult = Change & { result: ConfirmStep };

const DONE: ConfirmStep = { kind: 'DONE' };
const CONFLICT: ConfirmStep = { kind: 'CONFLICT' };

const lineRef = (line: OrderLine): LineRef => {
  const { reservationId, lineNo, variantId, units } = line;
  return { reservationId, lineNo, variantId, units };
};

// Las reservas vigentes de las líneas no vendidas: las que se congelan y se venden.
export const unsoldIds = (props: OrderProps): string[] =>
  unsoldLines(props).map((line) => line.reservationId);

const sameIds = (a: readonly string[], b: readonly string[]): boolean => {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((id, i) => id === right[i]);
};

// Anota el pago si no estaba; nunca se borra.
export function claim(change: Change, by: string, now: Date): void {
  if (change.props.paymentClaimedAt !== null) return;
  change.props = { ...change.props, paymentClaimedAt: now, paymentClaimedBy: by };
}

// Intento nuevo (pago tardío): libera lo del intento anterior y aparta de nuevo las no vendidas.
export function startAttemptChange(change: Change, input: Omit<ConfirmInput, 'by'>): void {
  const { snapshots, now, newReservationIds } = input;
  const release = releaseOf(change.props.lines, snapshots);
  const unsold = unsoldLines(change.props);
  unsold.forEach((line) => line.restartWith(newReservationIds(line.lineNo)));
  const lines = unsold.map(lineRef);
  const extra = { attempt: change.props.attempt + 1, attentionReason: null, expireReason: null };
  moveTo(change, 'RESERVING', now, extra);
  emit(change, now, (fields, at) => new OrderPlaced(fields, lines, release, at));
}

// Un pago sobre un pedido cancelado o rechazado (D2): anota el pago y responde 409, como siempre. Sin
// ninguna `UNUSED`, la abre por el total y abre el caso; con una `DUE` o `DONE` no hace nada más; con
// una `VOID`, abre el caso sin otra devolución, para que alguien corrija la quitada.
function confirmClosed(change: Change, input: ConfirmInput): ConfirmStep {
  claim(change, input.by, input.now);
  const unused = unusedOf(change.props);
  if (unused === undefined) openUnusedOnce(change, input.by, input.now);
  if (unused === undefined || unused.status === 'VOID') {
    flagAttention(change, 'PAYMENT_ON_CLOSED_ORDER', input.now);
  }
  return CONFLICT;
}

function confirmExpired(change: Change, input: ConfirmInput): ConfirmStep {
  claim(change, input.by, input.now);
  startAttemptChange(change, input);
  return DONE;
}

function confirmReserved(change: Change, input: ConfirmInput): ConfirmStep {
  claim(change, input.by, input.now);
  return { kind: 'FREEZE', reservationIds: unsoldIds(change.props) };
}

function confirmReserving(change: Change, input: ConfirmInput): ConfirmStep {
  claim(change, input.by, input.now);
  return DONE;
}

// Filas de «Confirmar pago» de la tabla de acciones, por el estado que queda tras conciliar.
const CONFIRM_ROWS: Record<OrderStatus, (change: Change, input: ConfirmInput) => ConfirmStep> = {
  PAID: () => DONE,
  CONFIRMING: () => DONE,
  CANCELLED: confirmClosed,
  REJECTED: confirmClosed,
  RESERVING: confirmReserving,
  EXPIRED: confirmExpired,
  RESERVED: confirmReserved,
};

// Paso 2 de «Confirmar pago», después de conciliar.
export function confirmPaymentChange(props: OrderProps, input: ConfirmInput): StepResult {
  const change: Change = { props, events: [] };
  const { expectedStatus } = input;
  if (expectedStatus && props.status !== expectedStatus) {
    return { ...change, result: { kind: 'STATUS_CHANGED', status: props.status } };
  }
  const result = CONFIRM_ROWS[change.props.status](change, input);
  return { ...change, result };
}

function toConfirming(change: Change, input: ConfirmInput): void {
  const lines = unsoldLines(change.props).map(lineRef);
  moveTo(change, 'CONFIRMING', input.now, { attentionReason: null });
  emit(change, input.now, (fields, at) => new OrderPaymentConfirmed(fields, lines, input.by, at));
}

// Paso 4 de «Confirmar pago», sin volver a leer, en el orden de D6.
export function completeConfirmationChange(
  props: OrderProps,
  frozen: boolean,
  frozenIds: readonly string[],
  input: ConfirmInput
): StepResult {
  if (props.status !== 'RESERVED') return confirmPaymentChange(props, input);
  const change: Change = { props, events: [] };
  const same = sameIds(unsoldIds(props), frozenIds);
  if (same && !frozen) startAttemptChange(change, input);
  if (same && frozen) toConfirming(change, input);
  return { ...change, result: DONE };
}

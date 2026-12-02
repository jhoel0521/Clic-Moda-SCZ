import { OrderCancelled } from '../events/order-events.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import type { OrderStatus } from '../value-objects/order-values.js';
import type { OrderProps } from './order.entity.js';
import {
  emit,
  flagAttention,
  hasPayment,
  moveTo,
  releaseOf,
  type Change,
} from './order-reconcile.js';

export type CancelResult = Change & { result: 'DONE' | 'CONFLICT' };

const CANCELLABLE: readonly OrderStatus[] = ['RESERVING', 'RESERVED', 'EXPIRED'];

// Pasa a CANCELLED y libera lo que deja. Con pago anotado abre un caso; sin pago, limpia el motivo.
// `expireReason` se conserva como historia.
function toCancelled(change: Change, snapshots: readonly ReservationSnapshot[], now: Date): void {
  const release = releaseOf(change.props.lines, snapshots);
  moveTo(change, 'CANCELLED', now);
  emit(change, now, (fields, at) => new OrderCancelled(fields, release, at));
  if (hasPayment(change.props)) flagAttention(change, 'CANCELLED_WITH_PAYMENT', now);
  else change.props = { ...change.props, attentionReason: null };
}

// Filas de «Cancelar», sobre el estado que queda tras conciliar. No lanza: el caso de uso decide.
export function cancelChange(
  props: OrderProps,
  snapshots: readonly ReservationSnapshot[],
  now: Date
): CancelResult {
  const change: Change = { props, events: [] };
  if (props.status === 'CANCELLED') return { ...change, result: 'DONE' };
  if (!CANCELLABLE.includes(props.status)) return { ...change, result: 'CONFLICT' };
  toCancelled(change, snapshots, now);
  return { ...change, result: 'DONE' };
}

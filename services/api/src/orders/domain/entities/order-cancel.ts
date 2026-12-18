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
import { openUnusedOnce } from './order-refund.js';

export type CancelResult = Change & { result: 'DONE' | 'CONFLICT' };

const CANCELLABLE: readonly OrderStatus[] = ['RESERVING', 'RESERVED', 'EXPIRED'];

// Pasa a CANCELLED y libera lo que deja. Con pago anotado abre un caso y deja el dinero por devolver:
// una `UNUSED` por el total, a nombre de quien cancela (D2). Sin pago, limpia el motivo.
// `expireReason` se conserva como historia.
function toCancelled(
  change: Change,
  snapshots: readonly ReservationSnapshot[],
  by: string,
  now: Date
): void {
  const release = releaseOf(change.props.lines, snapshots);
  moveTo(change, 'CANCELLED', now);
  emit(change, now, (fields, at) => new OrderCancelled(fields, release, at));
  if (!hasPayment(change.props)) {
    change.props = { ...change.props, attentionReason: null };
    return;
  }
  flagAttention(change, 'CANCELLED_WITH_PAYMENT', now);
  openUnusedOnce(change, by, now);
}

// D4: un CONFIRMING se cancela solo si su venta no se aplicó y sus ventas ya están bloqueadas.
const cancellable = (props: OrderProps, salesBlocked: boolean): boolean =>
  CANCELLABLE.includes(props.status) ||
  (props.status === 'CONFIRMING' && props.attentionReason === 'SALE_NOT_APPLIED' && salesBlocked);

// Filas de «Cancelar», sobre el estado que queda tras conciliar. No lanza: el caso de uso decide.
export function cancelChange(
  props: OrderProps,
  snapshots: readonly ReservationSnapshot[],
  by: string,
  now: Date,
  salesBlocked = false
): CancelResult {
  const change: Change = { props, events: [] };
  if (props.status === 'CANCELLED') return { ...change, result: 'DONE' };
  if (!cancellable(props, salesBlocked)) return { ...change, result: 'CONFLICT' };
  toCancelled(change, snapshots, by, now);
  return { ...change, result: 'DONE' };
}

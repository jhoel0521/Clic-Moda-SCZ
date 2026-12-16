import type { ReservationRef } from '../events/order-events.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import type { OrderStatus } from '../value-objects/order-values.js';
import type { OrderProps } from './order.entity.js';
import { unsoldIds } from './order-confirm.js';
import { hasPayment, unsoldLines } from './order-reconcile.js';

const CLOSED: readonly OrderStatus[] = ['CANCELLED', 'EXPIRED', 'REJECTED'];

const rowOf = (
  snapshots: readonly ReservationSnapshot[],
  reservationId: string
): ReservationSnapshot | undefined =>
  snapshots.find((snapshot) => snapshot.reservationId === reservationId);

// D3: las reservas que se congelan en un RESERVED con el pago anotado, si alguna sigue ACTIVE.
// Con todas FROZEN, o sin pago, no hay nada que congelar.
export function reservationsToHold(
  props: OrderProps,
  snapshots: readonly ReservationSnapshot[]
): string[] {
  if (props.status !== 'RESERVED' || !hasPayment(props)) return [];
  const ids = unsoldIds(props);
  return ids.some((id) => rowOf(snapshots, id)?.status === 'ACTIVE') ? ids : [];
}

// D4: la reserva vigente de cada línea no vendida, con las unidades de la línea.
export function salesToBlock(props: OrderProps): ReservationRef[] {
  return unsoldLines(props).map((line) => ({
    reservationId: line.reservationId,
    variantId: line.variantId,
    units: line.units,
  }));
}

// D8: un pedido cerrado hace `timeoutSeconds` o más que sigue reteniendo reservas vivas de sus líneas
// no vendidas. Los segundos le dan tiempo al `RELEASE` normal.
export function reservationsToRelease(
  props: OrderProps,
  snapshots: readonly ReservationSnapshot[],
  readAt: Date,
  timeoutSeconds: number
): ReservationRef[] {
  if (!CLOSED.includes(props.status)) return [];
  if (props.statusSince.getTime() > readAt.getTime() - timeoutSeconds * 1000) return [];
  return salesToBlock(props).filter((ref) => {
    const status = rowOf(snapshots, ref.reservationId)?.status;
    return status === 'ACTIVE' || status === 'FROZEN';
  });
}

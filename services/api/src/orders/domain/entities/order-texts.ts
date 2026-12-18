import type { DispatchText } from '../value-objects/dispatch-text.vo.js';
import type { OrderProps } from './order.entity.js';
import type { Change } from './order-reconcile.js';

// La nota del almacén y el seguimiento (D1). Ninguna escribe historial: no son pasos de entrega.

export type NoteResult = Change & { result: 'DONE' | 'SAME' };
export type TrackingResult = Change & { result: 'DONE' | 'SAME' | 'CONFLICT' };

// `<tipo>` o `<tipo>: <nota>`: el detalle del historial de un problema, su solución y un cierre (D2).
export function kindDetail(kind: string, note: string | null): string {
  return note === null ? kind : `${kind}: ${note}`;
}

// La nota vale en cualquier estado del pedido, también antes del pago. Null la borra.
export function setNoteChange(props: OrderProps, note: DispatchText | null): NoteResult {
  const value = note?.value ?? null;
  const change: Change = { props, events: [] };
  if (props.warehouseNote === value) return { ...change, result: 'SAME' };
  return { ...change, props: { ...props, warehouseNote: value }, result: 'DONE' };
}

// El seguimiento solo tiene sentido con el pedido `PAID` a domicilio o por terminal que ya salió.
function canTrack(props: OrderProps): boolean {
  const left = props.deliveryStatus === 'SENT' || props.deliveryStatus === 'DELIVERED';
  return props.status === 'PAID' && props.deliveryMode !== 'PICKUP' && left;
}

// Guía o enlace del viaje, en `SENT` o `DELIVERED`. Null lo borra.
export function setTrackingChange(
  props: OrderProps,
  tracking: DispatchText | null
): TrackingResult {
  const change: Change = { props, events: [] };
  if (!canTrack(props)) return { ...change, result: 'CONFLICT' };
  const value = tracking?.value ?? null;
  if (props.tracking === value) return { ...change, result: 'SAME' };
  return { ...change, props: { ...props, tracking: value }, result: 'DONE' };
}

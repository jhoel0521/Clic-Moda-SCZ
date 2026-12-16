import type { DeliveryAddress } from '../value-objects/delivery-address.vo.js';
import type { DeliveryMode } from '../value-objects/order-values.js';
import type { OrderProps } from './order.entity.js';
import type { Change } from './order-reconcile.js';

// El paso de entrega es un dato aparte del estado del pedido (D1): ninguna de estas funciones cambia
// `status` ni publica eventos. Operan sobre una copia y devuelven lo que `Order` aplica.

export type PreparedResult = Change & { result: 'DONE' | 'SAME' | 'ADDRESS_MISSING' | 'CONFLICT' };
export type DeliveredResult = Change & { result: 'DONE' | 'SAME' | 'CONFLICT' };
export type SetDeliveryResult = Change & { result: 'DONE' | 'CONFLICT' };

// «Preparado»: solo un pedido `PAID` por preparar. Repetirlo no cambia nada, también tras la entrega.
// A domicilio exige la dirección de entrega.
export function markPreparedChange(props: OrderProps, by: string, now: Date): PreparedResult {
  const change: Change = { props, events: [] };
  if (props.status !== 'PAID') return { ...change, result: 'CONFLICT' };
  if (props.deliveryStatus !== 'PENDING') return { ...change, result: 'SAME' };
  if (props.deliveryMode === 'DELIVERY' && props.deliveryAddress === null)
    return { ...change, result: 'ADDRESS_MISSING' };
  const next = { ...props, deliveryStatus: 'PREPARED' as const, preparedAt: now, preparedBy: by };
  return { ...change, props: next, result: 'DONE' };
}

// «Entregado»: solo un pedido `PAID` ya preparado; no se salta un paso. Repetirlo no cambia nada.
export function markDeliveredChange(props: OrderProps, by: string, now: Date): DeliveredResult {
  const change: Change = { props, events: [] };
  if (props.status !== 'PAID') return { ...change, result: 'CONFLICT' };
  if (props.deliveryStatus === 'DELIVERED') return { ...change, result: 'SAME' };
  if (props.deliveryStatus !== 'PREPARED') return { ...change, result: 'CONFLICT' };
  const next = {
    ...props,
    deliveryStatus: 'DELIVERED' as const,
    deliveredAt: now,
    deliveredBy: by,
  };
  return { ...change, props: next, result: 'DONE' };
}

// Modalidad y dirección: vale en cualquier estado salvo cancelado o rechazado, y hasta la entrega. De
// recojo la dirección queda nula aunque llegue una.
export function setDeliveryChange(
  props: OrderProps,
  mode: DeliveryMode,
  address: DeliveryAddress | null
): SetDeliveryResult {
  const change: Change = { props, events: [] };
  const closed = props.status === 'CANCELLED' || props.status === 'REJECTED';
  if (closed || props.deliveryStatus === 'DELIVERED') return { ...change, result: 'CONFLICT' };
  if (mode === 'DELIVERY' && address === null)
    throw new Error('Un pedido a domicilio se guarda con su dirección de entrega');
  const deliveryAddress = mode === 'DELIVERY' ? (address?.value ?? null) : null;
  return { ...change, props: { ...props, deliveryMode: mode, deliveryAddress }, result: 'DONE' };
}

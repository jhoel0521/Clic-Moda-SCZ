import type { DeliveryAddress } from '../value-objects/delivery-address.vo.js';
import type { DestinationCity } from '../value-objects/destination-city.vo.js';
import type { DispatchText } from '../value-objects/dispatch-text.vo.js';
import type { DeliveryMode, DeliveryStatus } from '../value-objects/order-values.js';
import type { PickupTime } from '../value-objects/pickup-time.vo.js';
import type { RecipientPhone } from '../value-objects/recipient-phone.vo.js';
import type { OrderProps } from './order.entity.js';
import type { Change, DeliveryLogEntry } from './order-reconcile.js';

// El paso de entrega es un dato aparte del estado del pedido (D1): ninguna de estas funciones cambia
// `status` ni publica eventos. Operan sobre una copia y devuelven lo que `Order` aplica.

// Lo que responden los tres pasos hacia adelante. `ADDRESS_MISSING` solo sale de «preparado».
export type AdvanceResult = Change & {
  result: 'DONE' | 'SAME' | 'PROBLEM_OPEN' | 'ADDRESS_MISSING' | 'CONFLICT';
};
export type PreparedResult = AdvanceResult;
export type SentResult = AdvanceResult;
export type DeliveredResult = AdvanceResult;

// `fields` nombra lo inválido y está vacío en los otros resultados.
export type SetDeliveryResult = Change & {
  result: 'DONE' | 'CONFLICT' | 'INVALID';
  fields: string[];
};

// Lo que `setDeliveryChange` recibe: `undefined` no toca el dato y `null` lo borra.
export interface DeliveryInput {
  mode: DeliveryMode;
  address?: DeliveryAddress | null;
  city?: DestinationCity | null;
  recipientName?: DispatchText | null;
  recipientPhone?: RecipientPhone | null;
  pickupAt?: PickupTime | null;
}

type AdvanceTarget = 'PREPARED' | 'SENT' | 'DELIVERED';

// El recorrido de cada modalidad: el recojo no pasa por «salió».
const ROAD: Record<DeliveryMode, readonly DeliveryStatus[]> = {
  PICKUP: ['PENDING', 'PREPARED', 'DELIVERED'],
  DELIVERY: ['PENDING', 'PREPARED', 'SENT', 'DELIVERED'],
  TERMINAL: ['PENDING', 'PREPARED', 'SENT', 'DELIVERED'],
};

// Las siete comprobaciones de D1, en ese orden; devuelve la primera que aplica, o null si cambia.
function advanceBlock(props: OrderProps, target: AdvanceTarget): AdvanceResult['result'] | null {
  if (props.status !== 'PAID' || props.deliveryStatus === 'RETURNED') return 'CONFLICT';
  const road = ROAD[props.deliveryMode];
  const want = road.indexOf(target);
  if (want < 0) return 'CONFLICT';
  const have = road.indexOf(props.deliveryStatus);
  if (have >= want) return 'SAME';
  if (have + 1 !== want) return 'CONFLICT';
  if (props.problemKind !== null) return 'PROBLEM_OPEN';
  const noAddress = props.deliveryMode === 'DELIVERY' && props.deliveryAddress === null;
  return target === 'PREPARED' && noAddress ? 'ADDRESS_MISSING' : null;
}

const STEP_FIELDS: Record<AdvanceTarget, (by: string, now: Date) => Partial<OrderProps>> = {
  PREPARED: (by, now) => ({ deliveryStatus: 'PREPARED', preparedAt: now, preparedBy: by }),
  SENT: (by, now) => ({ deliveryStatus: 'SENT', sentAt: now, sentBy: by }),
  DELIVERED: (by, now) => ({ deliveryStatus: 'DELIVERED', deliveredAt: now, deliveredBy: by }),
};

function advance(props: OrderProps, target: AdvanceTarget, by: string, now: Date): AdvanceResult {
  const change: Change = { props, events: [] };
  const blocked = advanceBlock(props, target);
  if (blocked !== null) return { ...change, result: blocked };
  const next = { ...props, ...STEP_FIELDS[target](by, now) };
  const log: DeliveryLogEntry[] = [{ kind: target, detail: null, by, at: now }];
  return { ...change, props: next, log, result: 'DONE' };
}

// «Preparado»: solo un pedido `PAID` por preparar. Repetirlo no cambia nada, también más adelante.
export function markPreparedChange(props: OrderProps, by: string, now: Date): PreparedResult {
  return advance(props, 'PREPARED', by, now);
}

// «Salió»: solo a domicilio o por terminal, desde «preparado».
export function markSentChange(props: OrderProps, by: string, now: Date): SentResult {
  return advance(props, 'SENT', by, now);
}

// «Entregado»: desde «preparado» en el recojo, o desde «salió» en los otros dos.
export function markDeliveredChange(props: OrderProps, by: string, now: Date): DeliveredResult {
  return advance(props, 'DELIVERED', by, now);
}

// Lo guardado con lo enviado ya aplicado: `undefined` deja lo guardado y `null` lo borra.
interface Merged {
  address: string | null;
  city: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  pickupAt: Date | null;
}

const given = <V>(sent: { value: V } | null | undefined, kept: V | null): V | null =>
  sent === undefined ? kept : (sent?.value ?? null);

function merged(props: OrderProps, input: DeliveryInput): Merged {
  return {
    address: given(input.address, props.deliveryAddress),
    city: given(input.city, props.deliveryCity),
    recipientName: given(input.recipientName, props.recipientName),
    recipientPhone: given(input.recipientPhone, props.recipientPhone),
    pickupAt: given(input.pickupAt, props.pickupAt),
  };
}

// Una cita distinta de la guardada que ya pasó. La misma se acepta aunque haya pasado.
function isNewAndPast(props: OrderProps, pickupAt: Date | null, now: Date): boolean {
  if (pickupAt === null || pickupAt.getTime() === props.pickupAt?.getTime()) return false;
  return pickupAt.getTime() < now.getTime();
}

// Lo que el modo exige y falta o llega null, y la cita nueva que ya pasó (D1).
function invalidFields(props: OrderProps, mode: DeliveryMode, data: Merged, now: Date): string[] {
  const needed: [boolean, string][] = [
    [mode === 'DELIVERY' && data.address === null, 'address'],
    [mode === 'TERMINAL' && data.city === null, 'city'],
    [mode === 'TERMINAL' && data.recipientName === null, 'recipientName'],
    [mode === 'PICKUP' && isNewAndPast(props, data.pickupAt, now), 'pickupAt'],
  ];
  return needed.filter(([failed]) => failed).map(([, field]) => field);
}

// Cerrado, entregado o cerrado con devolución, o cambiar la modalidad de uno que ya salió.
function isBlocked(props: OrderProps, mode: DeliveryMode): boolean {
  const closed = props.status === 'CANCELLED' || props.status === 'REJECTED';
  const ended = props.deliveryStatus === 'DELIVERED' || props.deliveryStatus === 'RETURNED';
  const switchedOnRoad = props.deliveryStatus === 'SENT' && mode !== props.deliveryMode;
  return closed || ended || switchedOnRoad;
}

// Lo ajeno al modo queda nulo; nombre y teléfono de quien recibe valen en los tres modos.
function applied(props: OrderProps, mode: DeliveryMode, data: Merged): OrderProps {
  return {
    ...props,
    deliveryMode: mode,
    deliveryAddress: mode === 'DELIVERY' ? data.address : null,
    deliveryCity: mode === 'TERMINAL' ? data.city : null,
    recipientName: data.recipientName,
    recipientPhone: data.recipientPhone,
    pickupAt: mode === 'PICKUP' ? data.pickupAt : null,
  };
}

const WATCHED: [string, (props: OrderProps) => unknown][] = [
  ['mode', (props) => props.deliveryMode],
  ['address', (props) => props.deliveryAddress],
  ['city', (props) => props.deliveryCity],
  ['recipientName', (props) => props.recipientName],
  ['recipientPhone', (props) => props.recipientPhone],
  ['pickupAt', (props) => props.pickupAt?.getTime() ?? null],
];

// Los nombres de lo que cambió, nunca sus valores (D2).
function changedNames(before: OrderProps, after: OrderProps): string[] {
  return WATCHED.filter(([, read]) => read(before) !== read(after)).map(([name]) => name);
}

// Modalidad y datos de la entrega (D1). Primero el `INVALID`, antes de mirar el paso y sin cambiar
// nada; después el `CONFLICT`. Guardar lo mismo no anota historial.
export function setDeliveryChange(
  props: OrderProps,
  input: DeliveryInput,
  by: string,
  now: Date
): SetDeliveryResult {
  const change: Change = { props, events: [] };
  const data = merged(props, input);
  const fields = invalidFields(props, input.mode, data, now);
  if (fields.length > 0) return { ...change, result: 'INVALID', fields };
  if (isBlocked(props, input.mode)) return { ...change, result: 'CONFLICT', fields: [] };
  const next = applied(props, input.mode, data);
  const names = changedNames(props, next);
  const detail = names.join(',');
  const log: DeliveryLogEntry[] =
    names.length === 0 ? [] : [{ kind: 'DELIVERY_CHANGED', detail, by, at: now }];
  return { ...change, props: next, log, result: 'DONE', fields: [] };
}

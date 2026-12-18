import { PICKUP_MISSED_AFTER_MS, type DispatchAlert } from './dispatch-alert.js';
import type { DeliveryMode, DeliveryStatus } from './value-objects/order-values.js';

// Lo que mira `sortDispatch` de un ítem del tablero. `alert` ya viene calculado con `dispatchAlert`.
export interface SortSubject {
  number: number;
  alert: DispatchAlert | null;
  deliveryMode: DeliveryMode;
  deliveryStatus: DeliveryStatus;
  paidAt: Date | null;
  preparedAt: Date | null;
  sentAt: Date | null;
  pickupAt: Date | null;
}

// Una cita «cercana» es la que cae dentro de las próximas 2 horas, o ya pasó.
const SOON_MS = PICKUP_MISSED_AFTER_MS;

const ALERT_RANK: Record<DispatchAlert, number> = {
  PROBLEM: 0,
  PICKUP_MISSED: 1,
  NOT_CONFIRMED: 2,
};
const SOON_RANK = 3;
const REST_RANK = 4;

const time = (date: Date | null): number => date?.getTime() ?? Number.MAX_SAFE_INTEGER;

function isSoonPickup(subject: SortSubject, now: Date): boolean {
  if (subject.deliveryMode !== 'PICKUP' || subject.pickupAt === null) return false;
  return subject.pickupAt.getTime() <= now.getTime() + SOON_MS;
}

// 0 a 2: con aviso, en el orden de los avisos; 3: recojo con cita cercana; 4: el resto.
function rankOf(subject: SortSubject, now: Date): number {
  if (subject.alert !== null) return ALERT_RANK[subject.alert];
  return isSoonPickup(subject, now) ? SOON_RANK : REST_RANK;
}

// La hora en que el pedido entró a su paso: pagado, preparado o salido.
function enteredStep(subject: SortSubject): number {
  if (subject.deliveryStatus === 'SENT') return time(subject.sentAt);
  if (subject.deliveryStatus === 'PREPARED') return time(subject.preparedAt);
  return time(subject.paidAt);
}

// Las citas cercanas van por hora de cita; todo lo demás, por la hora en que entró a su paso.
function clockOf(subject: SortSubject, rank: number): number {
  return rank === SOON_RANK ? time(subject.pickupAt) : enteredStep(subject);
}

// El orden de D4: avisos (`PROBLEM`, `PICKUP_MISSED`, `NOT_CONFIRMED`), después las citas cercanas,
// después el resto. Dentro de cada grupo el más antiguo primero y, si empatan, el menor número.
export function sortDispatch<T extends SortSubject>(items: readonly T[], now: Date): T[] {
  const keyed = items.map((item) => {
    const rank = rankOf(item, now);
    return { item, rank, clock: clockOf(item, rank) };
  });
  const byKey = (a: (typeof keyed)[number], b: (typeof keyed)[number]): number =>
    a.rank - b.rank || a.clock - b.clock || a.item.number - b.item.number;
  return keyed.sort(byKey).map(({ item }) => item);
}

import type { DeliveryMode, DeliveryStatus } from './value-objects/order-values.js';

// Los avisos del tablero (D4), en el orden en que se miran. Ninguno cambia el paso del pedido.
export type DispatchAlert = 'PROBLEM' | 'PICKUP_MISSED' | 'NOT_CONFIRMED';

const HOUR_MS = 3_600_000;

// Los plazos, justo al cumplirse ya cuentan.
export const PICKUP_MISSED_AFTER_MS = 2 * HOUR_MS;
export const YANGO_UNCONFIRMED_AFTER_MS = 3 * HOUR_MS;
export const TERMINAL_UNCONFIRMED_AFTER_MS = 5 * 24 * HOUR_MS;

// Lo que mira `dispatchAlert` de un pedido por entregar.
export interface AlertSubject {
  deliveryMode: DeliveryMode;
  deliveryStatus: DeliveryStatus;
  pickupAt: Date | null;
  sentAt: Date | null;
  // Un problema abierto, con el detalle que traiga: aquí solo importa que exista.
  problem: object | null;
}

const isOpen = (status: DeliveryStatus): boolean => status !== 'DELIVERED' && status !== 'RETURNED';

// Un recojo sin entregar 2 horas después de su cita.
function pickupMissed(subject: AlertSubject, now: Date): boolean {
  const { deliveryMode, deliveryStatus, pickupAt } = subject;
  if (deliveryMode !== 'PICKUP' || pickupAt === null || !isOpen(deliveryStatus)) return false;
  return now.getTime() >= pickupAt.getTime() + PICKUP_MISSED_AFTER_MS;
}

// Un pedido `SENT` sin noticias: 3 horas si es a domicilio, 5 días si es por terminal.
function notConfirmed(subject: AlertSubject, now: Date): boolean {
  const { deliveryMode, deliveryStatus, sentAt } = subject;
  if (deliveryStatus !== 'SENT' || sentAt === null) return false;
  if (deliveryMode === 'PICKUP') return false;
  const terminal = deliveryMode === 'TERMINAL';
  const wait = terminal ? TERMINAL_UNCONFIRMED_AFTER_MS : YANGO_UNCONFIRMED_AFTER_MS;
  return now.getTime() >= sentAt.getTime() + wait;
}

// El aviso de un pedido con el reloj del servidor: `PROBLEM` primero, después `PICKUP_MISSED`, después
// `NOT_CONFIRMED`, o null.
export function dispatchAlert(subject: AlertSubject, now: Date): DispatchAlert | null {
  if (subject.problem !== null) return 'PROBLEM';
  if (pickupMissed(subject, now)) return 'PICKUP_MISSED';
  return notConfirmed(subject, now) ? 'NOT_CONFIRMED' : null;
}

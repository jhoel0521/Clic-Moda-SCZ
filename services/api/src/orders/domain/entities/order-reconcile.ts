import {
  OrderAttentionRequired,
  OrderExpired,
  OrderPaid,
  OrderRejected,
  OrderReserved,
  type ReservationRef,
} from '../events/order-events.js';
import type { ReservationSnapshot, SnapshotStatus } from '../reservation-snapshot.js';
import type {
  AttentionReason,
  DeliveryLogKind,
  ExpireReason,
  LineStatus,
  OrderRejectReason,
  OrderStatus,
} from '../value-objects/order-values.js';
import {
  pendingEvent,
  type EventFactory,
  type OrderProps,
  type PendingEvent,
} from './order.entity.js';
import type { OrderLine } from './order-line.js';

// Una anotación del historial de entrega (D2). `detail` nunca lleva dirección, ciudad ni teléfono.
export interface DeliveryLogEntry {
  kind: DeliveryLogKind;
  detail: string | null;
  by: string;
  at: Date;
}

// Resultado de una función pura del pedido: el estado nuevo, los eventos que acumula y, si algo de la
// entrega cambió de verdad, sus anotaciones de historial (D2).
export interface Change {
  props: OrderProps;
  events: PendingEvent[];
  log?: DeliveryLogEntry[];
}

export interface ReconcileInput {
  snapshots: readonly ReservationSnapshot[];
  readAt: Date;
  now: Date;
  reservingTimeoutSeconds: number;
}

export interface ReconcileResult extends Change {
  ignored: ReservationSnapshot[];
}

// Lo que ve una regla de la tabla: la lectura, las horas y si alguna línea se vendió ahora.
export interface RuleContext extends ReconcileInput {
  soldNow: boolean;
}

type StateRules = (change: Change, ctx: RuleContext) => void;

// Regla (b): el estado de la reserva vigente, visto desde la línea. Una congelada figura ACTIVE.
const LINE_STATUS_OF: Record<SnapshotStatus, LineStatus> = {
  ACTIVE: 'ACTIVE',
  FROZEN: 'ACTIVE',
  SOLD: 'SOLD',
  RELEASED: 'RELEASED',
  EXPIRED: 'EXPIRED',
  REJECTED: 'REJECTED',
};

const LIVE: ReadonlySet<SnapshotStatus> = new Set(['ACTIVE', 'FROZEN']);

const byLineNo = (a: OrderLine, b: OrderLine): number => a.lineNo - b.lineNo;

export const unsoldLines = (props: OrderProps): OrderLine[] =>
  props.lines.filter((line) => line.status !== 'SOLD').sort(byLineNo);

export const allSold = (props: OrderProps): boolean =>
  props.lines.every((line) => line.status === 'SOLD');

export const hasPayment = (props: OrderProps): boolean => props.paymentClaimedAt !== null;

// La primera línea no vendida (menor `lineNo`) en alguno de esos estados.
export const firstUnsoldIn = (
  props: OrderProps,
  statuses: readonly LineStatus[]
): OrderLine | undefined => unsoldLines(props).find((line) => statuses.includes(line.status));

// Reglas (a) y (b) de una línea. Devuelve true si la línea pasó a SOLD en esta conciliación.
function applyLineRule(line: OrderLine, snapshots: readonly ReservationSnapshot[]): boolean {
  const ofLine = snapshots.filter((snapshot) => snapshot.lineNo === line.lineNo);
  const sold = ofLine.find((snapshot) => snapshot.status === 'SOLD');
  if (sold) return line.advanceTo('SOLD', sold.reservationId);
  const current = ofLine.find((snapshot) => snapshot.reservationId === line.reservationId);
  if (current) line.advanceTo(LINE_STATUS_OF[current.status], undefined, current.rejectReason);
  return false;
}

// Reglas de líneas, por número de línea. Las filas de una línea que el pedido no tiene se ignoran.
export function applyLineRules(
  lines: readonly OrderLine[],
  snapshots: readonly ReservationSnapshot[]
): { ignored: ReservationSnapshot[]; soldNow: boolean } {
  const known = new Set(lines.map((line) => line.lineNo));
  const ignored = snapshots.filter((snapshot) => !known.has(snapshot.lineNo));
  const sold = [...lines].sort(byLineNo).map((line) => applyLineRule(line, snapshots));
  return { ignored, soldNow: sold.some(Boolean) };
}

// D6 «`release`»: las reservas leídas ACTIVE o FROZEN más las vigentes no vendidas sin fila.
export function releaseOf(
  lines: readonly OrderLine[],
  snapshots: readonly ReservationSnapshot[]
): ReservationRef[] {
  const read = new Set(snapshots.map((snapshot) => snapshot.reservationId));
  return [...lines].sort(byLineNo).flatMap((line) => {
    const live = snapshots
      .filter((snapshot) => snapshot.lineNo === line.lineNo && LIVE.has(snapshot.status))
      .map((snapshot) => snapshot.reservationId);
    const unread = line.status !== 'SOLD' && !read.has(line.reservationId);
    const ids = unread ? [...live, line.reservationId] : live;
    return ids.map((reservationId) => ({
      reservationId,
      variantId: line.variantId,
      units: line.units,
    }));
  });
}

export function emit(change: Change, now: Date, make: EventFactory): void {
  change.events.push(pendingEvent(change.props, now, make));
}

// Cambio de estado: fija `statusSince`. Los eventos se acumulan después, con el estado nuevo.
export function moveTo(
  change: Change,
  status: OrderStatus,
  now: Date,
  extra: Partial<OrderProps> = {}
): void {
  change.props = { ...change.props, ...extra, status, statusSince: now };
}

// Abre (o reabre) un caso: el motivo nuevo reemplaza al anterior.
export function flagAttention(change: Change, reason: AttentionReason, now: Date): void {
  change.props = { ...change.props, attentionReason: reason };
  emit(change, now, (fields, at) => new OrderAttentionRequired(fields, reason, at));
}

// Abre el caso una sola vez: si ya es el motivo del pedido, no publica nada ni mueve `statusSince`.
export function flagOnce(change: Change, reason: AttentionReason, now: Date): void {
  if (change.props.attentionReason !== reason) flagAttention(change, reason, now);
}

export function toPaid(change: Change, now: Date): void {
  moveTo(change, 'PAID', now, { paidAt: now, attentionReason: null, expireReason: null });
  emit(change, now, (fields, at) => new OrderPaid(fields, at));
}

export function toExpired(
  change: Change,
  ctx: Pick<RuleContext, 'snapshots' | 'now'>,
  reason: ExpireReason,
  attention: AttentionReason | null
): void {
  const release = releaseOf(change.props.lines, ctx.snapshots);
  moveTo(change, 'EXPIRED', ctx.now, { expireReason: reason });
  emit(change, ctx.now, (fields, at) => new OrderExpired(fields, release, reason, at));
  if (attention) flagAttention(change, attention, ctx.now);
}

function toRejected(change: Change, ctx: RuleContext, reason: OrderRejectReason | null): void {
  const release = releaseOf(change.props.lines, ctx.snapshots);
  moveTo(change, 'REJECTED', ctx.now, { rejectReason: reason });
  emit(change, ctx.now, (fields, at) => new OrderRejected(fields, release, at));
}

// Reglas 2 y 3 de RESERVING: con el motivo de la primera línea rechazada.
function rejectedRule(change: Change, ctx: RuleContext, reason: OrderRejectReason | null): void {
  if (!hasPayment(change.props)) return toRejected(change, ctx, reason);
  const expire =
    reason === 'INSUFFICIENT_STOCK' ? 'LATE_PAYMENT_NO_STOCK' : 'STOCK_PROCESSING_FAILED';
  toExpired(change, ctx, expire, expire);
}

// Regla 4 de RESERVING: una reserva vencida o liberada vence el pedido con TTL.
function endedRule(change: Change, ctx: RuleContext): void {
  const attention = hasPayment(change.props) ? 'EXPIRED_WITH_PAYMENT' : null;
  toExpired(change, ctx, 'TTL', attention);
}

// Regla 5 de RESERVING: todas las no vendidas apartadas. Con pago, queda por confirmar.
function reservedRule(change: Change, now: Date): void {
  moveTo(change, 'RESERVED', now);
  emit(change, now, (fields, at) => new OrderReserved(fields, at));
  if (hasPayment(change.props)) flagAttention(change, 'PAYMENT_TO_CONFIRM', now);
}

// Regla 6 de RESERVING: el plazo se mide a la hora `at` (la de la lectura, o `now` sin lectura).
export function reservingOverdue(props: OrderProps, at: Date, timeoutSeconds: number): boolean {
  return props.statusSince.getTime() <= at.getTime() - timeoutSeconds * 1000;
}

export function expireOverdue(change: Change, ctx: Pick<RuleContext, 'snapshots' | 'now'>): void {
  toExpired(change, ctx, 'RESERVING_TIMEOUT', 'RESERVING_TIMEOUT');
}

function reservingRules(change: Change, ctx: RuleContext): void {
  const { props } = change;
  if (allSold(props)) return toPaid(change, ctx.now);
  const rejected = firstUnsoldIn(props, ['REJECTED']);
  if (rejected) return rejectedRule(change, ctx, rejected.rejectReason);
  if (firstUnsoldIn(props, ['EXPIRED', 'RELEASED'])) return endedRule(change, ctx);
  if (unsoldLines(props).every((line) => line.status === 'ACTIVE'))
    return reservedRule(change, ctx.now);
  if (reservingOverdue(props, ctx.readAt, ctx.reservingTimeoutSeconds)) expireOverdue(change, ctx);
}

// Sin lectura: solo la regla 6, con `now` y las líneas del propio pedido. Sin filas, el `release`
// lleva las reservas vigentes no vendidas.
export function reconcileOrderWithoutRead(
  props: OrderProps,
  now: Date,
  reservingTimeoutSeconds: number
): Change {
  const change: Change = { props, events: [] };
  if (props.status === 'RESERVING' && reservingOverdue(props, now, reservingTimeoutSeconds)) {
    expireOverdue(change, { snapshots: [], now });
  }
  return change;
}

const ENDED: readonly LineStatus[] = ['EXPIRED', 'RELEASED', 'REJECTED'];

// El pago anotado hace el plazo de la cola o más, sin motivo de atención: nadie lo ha confirmado.
function paymentUnconfirmed(change: Change, ctx: RuleContext): boolean {
  const { paymentClaimedAt, attentionReason } = change.props;
  if (paymentClaimedAt === null || attentionReason !== null) return false;
  return paymentClaimedAt.getTime() <= ctx.readAt.getTime() - ctx.reservingTimeoutSeconds * 1000;
}

function reservedRules(change: Change, ctx: RuleContext): void {
  if (allSold(change.props)) return toPaid(change, ctx.now);
  if (firstUnsoldIn(change.props, ENDED)) return endedRule(change, ctx);
  if (paymentUnconfirmed(change, ctx)) flagOnce(change, 'PAYMENT_TO_CONFIRM', ctx.now);
}

// Una línea no vendida cuya reserva vigente tiene la venta fallida.
function saleFailed(props: OrderProps, snapshots: readonly ReservationSnapshot[]): boolean {
  return unsoldLines(props).some((line) =>
    snapshots.some((row) => row.reservationId === line.reservationId && row.saleFailed)
  );
}

// Una línea no vendida terminó, su venta falló o el plazo de la cola ya pasó sin venta.
function saleNotApplied(change: Change, ctx: RuleContext): boolean {
  const { props } = change;
  return (
    firstUnsoldIn(props, ENDED) !== undefined ||
    saleFailed(props, ctx.snapshots) ||
    reservingOverdue(props, ctx.readAt, ctx.reservingTimeoutSeconds)
  );
}

// Un pedido con el pago anotado no vence: sigue CONFIRMING con sus pares y abre el caso una vez.
function confirmingRules(change: Change, ctx: RuleContext): void {
  if (allSold(change.props)) return toPaid(change, ctx.now);
  if (saleNotApplied(change, ctx)) flagOnce(change, 'SALE_NOT_APPLIED', ctx.now);
}

// CANCELLED y REJECTED: una venta que llega después del cierre abre un caso, sin cambiar de estado.
function closedRules(change: Change, ctx: RuleContext): void {
  if (ctx.soldNow) flagAttention(change, 'SALE_AFTER_CLOSE', ctx.now);
}

function expiredRules(change: Change, ctx: RuleContext): void {
  if (allSold(change.props)) return toPaid(change, ctx.now);
  closedRules(change, ctx);
}

const noRules: StateRules = () => undefined;

const STATE_RULES: Record<OrderStatus, StateRules> = {
  RESERVING: reservingRules,
  RESERVED: reservedRules,
  CONFIRMING: confirmingRules,
  PAID: noRules,
  CANCELLED: closedRules,
  EXPIRED: expiredRules,
  REJECTED: closedRules,
};

// La primera regla de la tabla del estado del pedido que se cumpla (D6, tabla de conciliación).
export function applyStateRules(change: Change, ctx: RuleContext): void {
  STATE_RULES[change.props.status](change, ctx);
}

// `props` es una copia: se cambia aquí y se devuelve con los eventos y las filas ignoradas.
export function reconcileOrder(props: OrderProps, input: ReconcileInput): ReconcileResult {
  const { ignored, soldNow } = applyLineRules(props.lines, input.snapshots);
  const change: Change = { props, events: [] };
  applyStateRules(change, { ...input, soldNow });
  return { ...change, ignored };
}

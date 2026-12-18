import type { AttentionReason } from '../value-objects/order-values.js';
import { REFUND_METHODS, type RefundMethod } from '../value-objects/refund-values.js';
import type { OrderProps } from './order.entity.js';
import { backToPending } from './order-delivery-back.js';
import type { Change } from './order-reconcile.js';
import {
  findRefund,
  NOT_SETTLED,
  pushLog,
  refundDetail,
  refundLog,
  refundNote,
  replaceRefund,
  validCents,
  type OrderRefund,
  type RefundResult,
} from './order-refund.js';

// Registrar (D2): lo devuelto, el medio, la nota (obligatoria si es menos que el monto) y la `key`
// que la ventana fijó al abrirse. Lo que falta o no vale es `INVALID` en su campo; `note` llega tal
// como se escribió.
export interface SettleRefundInput {
  amountCents?: number | null;
  method?: RefundMethod | null;
  note?: string | null;
  key: string;
}

// Quitar (D2): la nota es obligatoria.
export interface VoidRefundInput {
  note?: string | null;
  key: string;
}

type Outcome = RefundResult['result'];

// Los casos de atención que se cierran con la devolución `UNUSED` (D2, «El caso de atención»).
const CASE_REASONS: readonly AttentionReason[] = [
  'CANCELLED_WITH_PAYMENT',
  'PAYMENT_ON_CLOSED_ORDER',
];

// El caso que vuelve al corregir la `UNUSED`, según el estado del pedido.
const CASE_OF: Partial<Record<OrderProps['status'], AttentionReason>> = {
  CANCELLED: 'CANCELLED_WITH_PAYMENT',
  REJECTED: 'PAYMENT_ON_CLOSED_ORDER',
};

const outcome = (props: OrderProps, result: Outcome, fields: string[] = []): RefundResult => ({
  props,
  events: [],
  result,
  fields,
});

// Registrar o quitar la `UNUSED` cierra su caso; las otras devoluciones no lo tocan.
function closeCase(change: Change, refund: OrderRefund): void {
  const reason = change.props.attentionReason;
  if (refund.kind !== 'UNUSED' || reason === null || !CASE_REASONS.includes(reason)) return;
  change.props = { ...change.props, attentionReason: null };
}

// Corregir la `UNUSED` reabre su caso si el pedido no tiene otro. Sin `flagAttention`: no publica
// otro `order.attention_required`.
function reopenCase(change: Change, refund: OrderRefund): void {
  const reason = CASE_OF[change.props.status];
  if (refund.kind !== 'UNUSED' || change.props.attentionReason !== null || !reason) return;
  change.props = { ...change.props, attentionReason: reason };
}

// Ya registrada con esa `key` es `SAME`; registrada con otra, quitada, o `DUE` con su propia `key`
// (alguien corrigió ese registro) es `REFUND_CONFLICT`.
function earlierSettle(refund: OrderRefund, key: string): 'SAME' | 'REFUND_CONFLICT' | null {
  if (refund.status === 'DONE' && refund.lastKey === key) return 'SAME';
  if (refund.status !== 'DUE' || refund.lastKey === key) return 'REFUND_CONFLICT';
  return null;
}

// Lo que no vale al registrar, en el orden de D4. Lo exporta para que el caso de uso junte sus campos.
export function invalidSettleFields(refund: OrderRefund, input: SettleRefundInput): string[] {
  const fields: string[] = [];
  const { amountCents, method } = input;
  const note = refundNote(input.note);
  if (!validCents(amountCents, 1, refund.amountCents)) fields.push('amountCents');
  const less = typeof amountCents === 'number' && amountCents < refund.amountCents;
  if (!note.ok || (less && note.value === null)) fields.push('note');
  if (method === null || method === undefined || !REFUND_METHODS.includes(method)) {
    fields.push('method');
  }
  return fields;
}

function settled(
  props: OrderProps,
  refund: OrderRefund,
  input: SettleRefundInput,
  by: string,
  now: Date
): RefundResult {
  const change: Change = { props, events: [] };
  const [returnedCents, method] = [input.amountCents as number, input.method as RefundMethod];
  const doneNote = refundNote(input.note).value;
  replaceRefund(change, {
    ...refund,
    ...{ status: 'DONE' as const, returnedCents, method, doneNote, doneAt: now, doneBy: by },
    lastKey: input.key,
  });
  const detail = refundDetail(method, returnedCents, doneNote);
  pushLog(change, refundLog('REFUND_DONE', detail, by, now));
  closeCase(change, refund);
  return { ...change, result: 'DONE', fields: [] };
}

// Registrar (D2): pasa una `DUE` a `DONE`. No mueve dinero ni cambia el estado del pedido.
export function settleRefundChange(
  props: OrderProps,
  no: number,
  input: SettleRefundInput,
  by: string,
  now: Date
): RefundResult {
  const refund = findRefund(props, no);
  if (refund === undefined) return outcome(props, 'REFUND_NOT_FOUND');
  const earlier = earlierSettle(refund, input.key);
  if (earlier !== null) return outcome(props, earlier);
  const fields = invalidSettleFields(refund, input);
  if (fields.length > 0) return outcome(props, 'INVALID', fields);
  return settled(props, refund, input, by, now);
}

// La hora que se ve de una devolución: la del registro o la de la quita.
const seenAt = (refund: OrderRefund): Date | null =>
  refund.status === 'DONE' ? refund.doneAt : refund.voidedAt;

// `REFUND_BACK` lleva lo que se borra: el medio o `VOID`, sus centavos y su nota.
function backDetail(refund: OrderRefund): string {
  if (refund.status === 'DONE') {
    return refundDetail(refund.method ?? '', refund.returnedCents ?? 0, refund.doneNote);
  }
  return refundDetail('VOID', refund.amountCents, refund.voidNote);
}

function reopened(props: OrderProps, refund: OrderRefund, by: string, now: Date): RefundResult {
  const change: Change = { props, events: [] };
  replaceRefund(change, { ...refund, status: 'DUE', ...NOT_SETTLED });
  pushLog(change, refundLog('REFUND_BACK', backDetail(refund), by, now));
  reopenCase(change, refund);
  return { ...change, result: 'DONE', fields: [] };
}

// Corregir (D2): una `DONE` o `VOID` vuelve a `DUE` y borra lo registrado o la quita, menos
// `lastKey`. `at` es la hora que se vio, al milisegundo; una `DUE` es `SAME` sin mirarla. Una `PAIRS`
// quitada no vuelve: sus pares ya están otra vez en el pedido.
export function reopenRefundChange(
  props: OrderProps,
  no: number,
  at: Date,
  by: string,
  now: Date
): RefundResult {
  const refund = findRefund(props, no);
  if (refund === undefined) return outcome(props, 'REFUND_NOT_FOUND');
  if (refund.status === 'DUE') return outcome(props, 'SAME');
  if (refund.kind === 'PAIRS' && refund.status === 'VOID') return outcome(props, 'REFUND_CONFLICT');
  if (seenAt(refund)?.getTime() !== at.getTime()) return outcome(props, 'REFUND_CONFLICT');
  return reopened(props, refund, by, now);
}

// Una `PAIRS` abierta antes de la entrega se quita con el pedido por preparar o listo; una abierta
// después, mientras siga entregado.
function pairsCanComeBack(props: OrderProps, refund: OrderRefund): boolean {
  if (props.status !== 'PAID') return false;
  if (refund.afterDelivery) return props.deliveryStatus === 'DELIVERED';
  return props.deliveryStatus === 'PENDING' || props.deliveryStatus === 'PREPARED';
}

// Ya quitada es `SAME`; registrada, o `DUE` con su propia `key` (alguien la corrigió), es
// `REFUND_CONFLICT`; los pares que ya no pueden volver al pedido son `CONFLICT`.
function earlierVoid(props: OrderProps, refund: OrderRefund, key: string): Outcome | null {
  if (refund.status === 'VOID') return 'SAME';
  if (refund.status === 'DONE' || refund.lastKey === key) return 'REFUND_CONFLICT';
  if (refund.kind === 'PAIRS' && !pairsCanComeBack(props, refund)) return 'CONFLICT';
  return null;
}

function voided(
  props: OrderProps,
  refund: OrderRefund,
  input: VoidRefundInput,
  by: string,
  now: Date
): RefundResult {
  const change: Change = { props, events: [] };
  const voidNote = refundNote(input.note).value;
  replaceRefund(change, {
    ...refund,
    ...{ status: 'VOID' as const, voidNote, voidedAt: now, voidedBy: by, lastKey: input.key },
  });
  const detail = refundDetail(refund.kind, refund.amountCents, voidNote);
  pushLog(change, refundLog('REFUND_VOID', detail, by, now));
  const packed = !refund.afterDelivery && props.deliveryStatus === 'PREPARED';
  if (refund.kind === 'PAIRS' && packed) backToPending(change, by, now);
  closeCase(change, refund);
  return { ...change, result: 'DONE', fields: [] };
}

// Quitar (D2): una `DUE` pasa a `VOID` porque no había nada que devolver. Una `PAIRS` devuelve sus
// pares al pedido; un paquete listo vuelve a «por preparar». No descuenta stock.
export function voidRefundChange(
  props: OrderProps,
  no: number,
  input: VoidRefundInput,
  by: string,
  now: Date
): RefundResult {
  const refund = findRefund(props, no);
  if (refund === undefined) return outcome(props, 'REFUND_NOT_FOUND');
  const earlier = earlierVoid(props, refund, input.key);
  if (earlier !== null) return outcome(props, earlier);
  if (refundNote(input.note).value === null) return outcome(props, 'INVALID', ['note']);
  return voided(props, refund, input, by, now);
}

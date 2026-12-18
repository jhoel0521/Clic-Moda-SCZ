import { OrderReturned, type ReturnedLine } from '../events/order-events.js';
import type { DispatchText } from '../value-objects/dispatch-text.vo.js';
import type { ReturnReason } from '../value-objects/order-values.js';
import type { OrderProps } from './order.entity.js';
import { emit, type Change, type DeliveryLogEntry } from './order-reconcile.js';
import { NO_PROBLEM } from './order-problem.js';
import { addRefund, pairsCents, unitsLeft } from './order-refund.js';
import { kindDetail } from './order-texts.js';

// `fields` nombra lo inválido (`note`, `restockLines`) y está vacío en los otros resultados.
export type ReturnResult = Change & {
  result: 'DONE' | 'SAME' | 'CONFLICT' | 'INVALID';
  fields: string[];
};

export interface ReturnInput {
  reason: ReturnReason;
  note: DispatchText | null;
  // Números de línea (desde 1) cuyos pares vuelven a la venta. Vacía si el pedido ya salió.
  restockLines: readonly number[];
}

const sameSet = (a: readonly number[], b: readonly number[]): boolean => {
  const left = new Set(a);
  return left.size === new Set(b).size && b.every((lineNo) => left.has(lineNo));
};

// Cerrar dos veces: igual motivo y mismo conjunto de líneas, en cualquier orden, es `SAME` (la nota
// no se compara y queda la primera); con otro motivo u otras líneas, `CONFLICT`.
function earlierBlock(props: OrderProps, input: ReturnInput): 'SAME' | 'CONFLICT' | null {
  if (props.status !== 'PAID') return 'CONFLICT';
  if (props.deliveryStatus === 'DELIVERED') return 'CONFLICT';
  if (props.deliveryStatus !== 'RETURNED') return null;
  const sameLines = sameSet(props.returnedLines ?? [], input.restockLines);
  return props.returnReason === input.reason && sameLines ? 'SAME' : 'CONFLICT';
}

// Líneas que existen, sin repetir y con pares que todavía van en el pedido (una apartada entera con
// otra devolución no vuelve otra vez); con el pedido en camino, ninguna: el par no está en el showroom.
function validLines(props: OrderProps, lines: readonly number[]): boolean {
  const unique = new Set(lines).size === lines.length;
  const onRoad = props.deliveryStatus === 'SENT' && lines.length > 0;
  return unique && !onRoad && lines.every((lineNo) => unitsLeft(props, lineNo) > 0);
}

function invalidFields(props: OrderProps, input: ReturnInput): string[] {
  const fields: string[] = [];
  if (input.reason === 'OTHER' && input.note === null) fields.push('note');
  if (!validLines(props, input.restockLines)) fields.push('restockLines');
  return fields;
}

function closed(props: OrderProps, input: ReturnInput, by: string, now: Date): OrderProps {
  return {
    ...props,
    ...NO_PROBLEM,
    ...{ deliveryStatus: 'RETURNED' as const, returnedAt: now, returnedBy: by },
    ...{ returnReason: input.reason, returnNote: input.note?.value ?? null },
    returnedLines: [...input.restockLines].sort((a, b) => a - b),
  };
}

// Si había un problema abierto, primero «resuelto» y después el cierre (D1).
function closeLog(
  props: OrderProps,
  input: ReturnInput,
  by: string,
  now: Date
): DeliveryLogEntry[] {
  const detail = kindDetail(input.reason, input.note?.value ?? null);
  const closing: DeliveryLogEntry = { kind: 'RETURNED', detail, by, at: now };
  if (props.problemKind === null) return [closing];
  const solved = kindDetail(props.problemKind, props.problemNote);
  return [{ kind: 'PROBLEM_SOLVED', detail: solved, by, at: now }, closing];
}

// Los pares que vuelven, con su variante y los pares que le quedaban a la línea, sin los que ya se
// apartaron con otra devolución (D2).
function returnedLines(props: OrderProps, lineNos: readonly number[]): ReturnedLine[] {
  return props.lines
    .filter((line) => lineNos.includes(line.lineNo))
    .map(({ lineNo, variantId }) => ({ lineNo, variantId, units: unitsLeft(props, lineNo) }))
    .sort((a, b) => a.lineNo - b.lineNo);
}

// El dinero queda por devolver: una `RETURN` por el precio de los pares que todavía iban en el pedido.
// Un pedido sin entregar siempre conserva un par, así que el monto nunca es 0; si lo fuera, no se abre.
function returnRefund(change: Change, by: string, now: Date): void {
  const amountCents = pairsCents(change.props);
  if (amountCents === 0) return;
  const data = {
    kind: 'RETURN' as const,
    amountCents,
    note: null,
    lines: [],
    afterDelivery: false,
  };
  addRefund(change, data, by, now);
}

// Cerrar con devolución (D1, D6): conserva `prepared_*`, `sent_*` y el seguimiento, cierra el problema
// y publica `order.returned` con los pares que vuelven. No mueve dinero: lo deja por devolver. El `INVALID` va después de
// los conflictos: un pedido entregado o ya cerrado de otra forma es 409 aunque los datos sobren.
export function returnChange(
  props: OrderProps,
  input: ReturnInput,
  by: string,
  now: Date
): ReturnResult {
  const base: Change = { props, events: [] };
  const block = earlierBlock(props, input);
  if (block !== null) return { ...base, result: block, fields: [] };
  const fields = invalidFields(props, input);
  if (fields.length > 0) return { ...base, result: 'INVALID', fields };
  const change: Change = { props: closed(props, input, by, now), events: [] };
  change.log = closeLog(props, input, by, now);
  const lines = returnedLines(props, input.restockLines);
  emit(change, now, (event, at) => new OrderReturned(event, by, lines, at));
  returnRefund(change, by, now);
  return { ...change, result: 'DONE', fields: [] };
}

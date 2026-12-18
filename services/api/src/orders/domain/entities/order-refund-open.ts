import { OrderPairsReturned, type ReturnedLine } from '../events/order-events.js';
import { REFUND_MAX_CENTS, type OpenableRefundKind } from '../value-objects/refund-values.js';
import type { OrderProps } from './order.entity.js';
import { backToPending } from './order-delivery-back.js';
import { emit, type Change } from './order-reconcile.js';
import {
  addRefund,
  findRefund,
  nextRefundNo,
  refundNote,
  unitsLeft,
  validCents,
  type NewRefund,
  type OrderRefund,
  type RefundLine,
  type RefundResult,
} from './order-refund.js';

// Una línea tal como llega: todo puede faltar, y lo que falta o no vale es `INVALID` en `lines` (D4).
export interface RefundLineInput {
  lineNo?: number | null;
  units?: number | null;
  restock?: boolean | null;
}

// Abrir una devolución (D2). `no` es el número que la ventana fijó al abrirse. Con `PAIRS` valen
// `lines` y `note` (opcional); con `EXTRA`, `amountCents` y `note` (obligatoria). Lo demás se ignora.
// `note` llega tal como se escribió: aquí se limpia y se mide.
export interface OpenRefundInput {
  no: number;
  kind: OpenableRefundKind;
  lines?: readonly RefundLineInput[] | null;
  amountCents?: number | null;
  note?: string | null;
}

type Request = Omit<NewRefund, 'afterDelivery'>;

const positiveInt = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1;

// Las líneas con su forma completa y en orden de línea, o null si alguna no la tiene.
function cleanLines(lines: readonly RefundLineInput[] | null | undefined): RefundLine[] | null {
  if (lines === null || lines === undefined) return null;
  const clean: RefundLine[] = [];
  for (const entry of lines) {
    const { lineNo, units, restock }: RefundLineInput = entry ?? {};
    if (!positiveInt(lineNo) || !positiveInt(units) || typeof restock !== 'boolean') return null;
    clean.push({ lineNo, units, restock });
  }
  return clean.sort((a, b) => a.lineNo - b.lineNo);
}

// El precio de esos pares; las líneas que no existen no suman.
function linesCents(props: OrderProps, lines: readonly RefundLine[]): number {
  return lines.reduce((total, { lineNo, units }) => {
    const line = props.lines.find((candidate) => candidate.lineNo === lineNo);
    return total + (line === undefined ? 0 : units * line.priceCents);
  }, 0);
}

// Lo que pide la petición, con la forma con que se guarda; null si sus líneas no tienen forma.
function requestOf(props: OrderProps, input: OpenRefundInput): Request | null {
  const note = refundNote(input.note).value;
  if (input.kind === 'EXTRA') {
    return { kind: 'EXTRA', amountCents: input.amountCents ?? 0, note, lines: [] };
  }
  const lines = cleanLines(input.lines);
  if (lines === null) return null;
  return { kind: 'PAIRS', amountCents: linesCents(props, lines), note, lines };
}

const lineKey = ({ lineNo, units, restock }: RefundLine): string => `${lineNo}:${units}:${restock}`;

// Mismas líneas en cualquier orden.
function sameLines(a: readonly RefundLine[], b: readonly RefundLine[]): boolean {
  const left = a.map(lineKey).sort();
  const right = b.map(lineKey).sort();
  return left.length === right.length && left.every((key, i) => key === right[i]);
}

function sameRequest(refund: OrderRefund, request: Request | null, by: string): boolean {
  if (request === null || refund.openedBy !== by) return false;
  const { kind, amountCents, note, lines } = request;
  const sameData = refund.kind === kind && refund.amountCents === amountCents;
  return sameData && refund.note === note && sameLines(refund.lines, lines);
}

// Pasos 1 y 2: ese número ya existe (mismos datos y persona es `SAME`, aunque esté `VOID`), o no es
// el siguiente. Van antes que el estado del pedido: un reintento tras una quita no es un conflicto.
function earlierOpen(
  props: OrderProps,
  input: OpenRefundInput,
  by: string
): 'SAME' | 'REFUND_CONFLICT' | null {
  const existing = findRefund(props, input.no);
  if (existing !== undefined) {
    return sameRequest(existing, requestOf(props, input), by) ? 'SAME' : 'REFUND_CONFLICT';
  }
  return input.no === nextRefundNo(props.refunds) ? null : 'REFUND_CONFLICT';
}

// Paso 3: solo un pedido `PAID`, salvo una `EXTRA` en un cancelado o rechazado con el pago anotado.
// Un par no se aparta con el pedido en camino ni cerrado.
function canOpen(props: OrderProps, kind: OpenableRefundKind): boolean {
  if (kind === 'PAIRS') {
    const gone = props.deliveryStatus === 'SENT' || props.deliveryStatus === 'RETURNED';
    return props.status === 'PAID' && !gone;
  }
  if (props.status === 'PAID') return true;
  const closed = props.status === 'CANCELLED' || props.status === 'REJECTED';
  return closed && props.paymentClaimedAt !== null;
}

const pairsLeft = (props: OrderProps): number =>
  props.lines.reduce((total, line) => total + unitsLeft(props, line.lineNo), 0);

// Paso 4: líneas sin repetir, que existen, con los pares que les quedan, y un pedido sin entregar
// que conserva al menos uno.
function validPairs(props: OrderProps, lines: readonly RefundLine[] | null): boolean {
  if (lines === null || lines.length === 0) return false;
  if (new Set(lines.map((line) => line.lineNo)).size !== lines.length) return false;
  if (lines.some(({ lineNo, units }) => units > unitsLeft(props, lineNo))) return false;
  const taken = lines.reduce((total, line) => total + line.units, 0);
  return props.deliveryStatus === 'DELIVERED' || pairsLeft(props) - taken >= 1;
}

// Paso 4: lo que no vale, en el orden de D4. Lo exporta para que el caso de uso junte sus campos.
export function invalidOpenFields(props: OrderProps, input: OpenRefundInput): string[] {
  const note = refundNote(input.note);
  if (input.kind === 'PAIRS') {
    const fields = validPairs(props, cleanLines(input.lines)) ? [] : ['lines'];
    return note.ok ? fields : [...fields, 'note'];
  }
  const fields = validCents(input.amountCents, 1, REFUND_MAX_CENTS) ? [] : ['amountCents'];
  return note.value === null ? [...fields, 'note'] : fields;
}

// Los pares que vuelven a la venta, con su variante.
function restockLines(props: OrderProps, refund: OrderRefund): ReturnedLine[] {
  return refund.lines
    .filter((line) => line.restock)
    .map(({ lineNo, units }) => {
      const variantId = props.lines.find((line) => line.lineNo === lineNo)?.variantId ?? '';
      return { lineNo, variantId, units };
    });
}

// Paso 5: abre; un par apartado de un paquete listo lo devuelve a «por preparar», y los pares que
// vuelven a la venta publican `order.pairs_returned`.
function opened(props: OrderProps, request: Request, by: string, now: Date): RefundResult {
  const change: Change = { props, events: [] };
  const afterDelivery = props.deliveryStatus === 'DELIVERED';
  const refund = addRefund(change, { ...request, afterDelivery }, by, now);
  if (request.kind === 'PAIRS' && props.deliveryStatus === 'PREPARED') {
    backToPending(change, by, now);
  }
  const lines = restockLines(props, refund);
  if (lines.length > 0) {
    emit(change, now, (fields, at) => new OrderPairsReturned(fields, refund.no, by, lines, at));
  }
  return { ...change, result: 'DONE', fields: [] };
}

// Abrir una devolución (D2): para en la primera regla que aplica. No mueve dinero ni stock.
export function openRefundChange(
  props: OrderProps,
  input: OpenRefundInput,
  by: string,
  now: Date
): RefundResult {
  const base: Change = { props, events: [] };
  const earlier = earlierOpen(props, input, by);
  if (earlier !== null) return { ...base, result: earlier, fields: [] };
  if (!canOpen(props, input.kind)) return { ...base, result: 'CONFLICT', fields: [] };
  const fields = invalidOpenFields(props, input);
  const request = requestOf(props, input);
  if (fields.length > 0 || request === null) return { ...base, result: 'INVALID', fields };
  return opened(props, request, by, now);
}

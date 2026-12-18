import { cleanText } from '../value-objects/clean-text.js';
import { DispatchText, NOTE_MAX } from '../value-objects/dispatch-text.vo.js';
import type { RefundKind, RefundMethod, RefundStatus } from '../value-objects/refund-values.js';
import type { OrderProps } from './order.entity.js';
import type { Change, DeliveryLogEntry } from './order-reconcile.js';

// Los pares de una línea que salen del pedido con una devolución `PAIRS`. `restock`: vuelven a la venta.
export interface RefundLine {
  lineNo: number;
  units: number;
  restock: boolean;
}

// Una devolución del pedido (D1, D2), con las claves de «Pedido del personal» de D4 más `lastKey`. Lo
// que no aplica a su estado es null. `openedBy` solo es null en las `UNUSED` del relleno de pedidos
// anteriores. `lastKey` es la `key` del último registro o de la última quita; corregir no la borra.
export interface OrderRefund {
  no: number;
  kind: RefundKind;
  status: RefundStatus;
  amountCents: number;
  note: string | null;
  openedAt: Date;
  openedBy: string | null;
  afterDelivery: boolean;
  returnedCents: number | null;
  method: RefundMethod | null;
  doneNote: string | null;
  doneAt: Date | null;
  doneBy: string | null;
  voidNote: string | null;
  voidedAt: Date | null;
  voidedBy: string | null;
  lines: RefundLine[];
  lastKey: string | null;
}

// Lo que devuelve cada acción sobre una devolución (D2). `fields` nombra lo inválido con `INVALID` y
// está vacío en los otros resultados. `CONFLICT` es el paso o el estado del pedido; `REFUND_CONFLICT`,
// la devolución.
export type RefundResult = Change & {
  result: 'DONE' | 'SAME' | 'CONFLICT' | 'REFUND_CONFLICT' | 'REFUND_NOT_FOUND' | 'INVALID';
  fields: string[];
};

// Lo que hace falta para abrir una devolución; el número, el estado y la hora los pone `addRefund`.
export interface NewRefund {
  kind: RefundKind;
  amountCents: number;
  note: string | null;
  lines: RefundLine[];
  afterDelivery: boolean;
}

// Los datos de registrar y de quitar, todos nulos: así queda una devolución `DUE`.
export const NOT_SETTLED = {
  ...{ returnedCents: null, method: null, doneNote: null, doneAt: null, doneBy: null },
  ...{ voidNote: null, voidedAt: null, voidedBy: null },
} satisfies Partial<OrderRefund>;

export const copyRefund = (refund: OrderRefund): OrderRefund => ({
  ...refund,
  lines: refund.lines.map((line) => ({ ...line })),
});

// Viva: la que no está `VOID`.
export const isLive = (refund: OrderRefund): boolean => refund.status !== 'VOID';

export const findRefund = (props: OrderProps, no: number): OrderRefund | undefined =>
  props.refunds.find((refund) => refund.no === no);

// El número que le toca a la próxima: el mayor del pedido más 1, contando las `VOID`.
export const nextRefundNo = (refunds: readonly OrderRefund[]): number =>
  refunds.reduce((max, refund) => Math.max(max, refund.no), 0) + 1;

// Los pares de la línea apartados en devoluciones `PAIRS` vivas.
export function unitsOut(refunds: readonly OrderRefund[], lineNo: number): number {
  return refunds
    .filter((refund) => refund.kind === 'PAIRS' && isLive(refund))
    .flatMap((refund) => refund.lines)
    .filter((line) => line.lineNo === lineNo)
    .reduce((total, line) => total + line.units, 0);
}

// Los pares que todavía van en la línea; 0 si la línea no existe.
export function unitsLeft(props: OrderProps, lineNo: number): number {
  const line = props.lines.find((candidate) => candidate.lineNo === lineNo);
  return line === undefined ? 0 : line.units - unitsOut(props.refunds, lineNo);
}

// El precio de los pares que quedan en el pedido.
export function pairsCents(props: OrderProps): number {
  return props.lines.reduce(
    (total, line) => total + unitsLeft(props, line.lineNo) * line.priceCents,
    0
  );
}

// El total del pedido, con todos sus pares: lo que se pagó.
export const orderTotalCents = (props: OrderProps): number =>
  props.lines.reduce((total, line) => total + line.subtotalCents, 0);

// `detail` del historial (D4): `<código> <centavos>` y, si hay nota, `: <nota>`. Con una nota de 300
// caracteres cabe en los 340 de la columna.
export function refundDetail(code: string, cents: number, note: string | null): string {
  const head = `${code} ${cents}`;
  return note === null ? head : `${head}: ${note}`;
}

export const refundLog = (
  kind: DeliveryLogEntry['kind'],
  detail: string,
  by: string,
  now: Date
): DeliveryLogEntry => ({ kind, detail, by, at: now });

export function pushLog(change: Change, entry: DeliveryLogEntry): void {
  change.log = [...(change.log ?? []), entry];
}

// Abre una devolución `DUE` con el número siguiente y anota `REFUND_DUE`. Devuelve la nueva.
export function addRefund(change: Change, data: NewRefund, by: string, now: Date): OrderRefund {
  const refund: OrderRefund = {
    ...data,
    lines: data.lines.map((line) => ({ ...line })),
    no: nextRefundNo(change.props.refunds),
    status: 'DUE',
    ...{ openedAt: now, openedBy: by, lastKey: null },
    ...NOT_SETTLED,
  };
  change.props = { ...change.props, refunds: [...change.props.refunds, refund] };
  const detail = refundDetail(data.kind, data.amountCents, data.note);
  pushLog(change, refundLog('REFUND_DUE', detail, by, now));
  return refund;
}

// La devolución por un pago sobre un pedido cerrado; un pedido tiene como mucho una (D2).
export const unusedOf = (props: OrderProps): OrderRefund | undefined =>
  props.refunds.find((refund) => refund.kind === 'UNUSED');

// Abre la `UNUSED` por el total, a nombre de `by`, solo si el pedido no tiene ninguna, viva o no.
// Devuelve si la abrió. Es el único lugar que la abre: así nunca hay dos.
export function openUnusedOnce(change: Change, by: string, now: Date): boolean {
  if (unusedOf(change.props) !== undefined) return false;
  const amountCents = orderTotalCents(change.props);
  const data = {
    kind: 'UNUSED' as const,
    amountCents,
    note: null,
    lines: [],
    afterDelivery: false,
  };
  addRefund(change, data, by, now);
  return true;
}

// Reemplaza la devolución de ese número por `refund`.
export function replaceRefund(change: Change, refund: OrderRefund): void {
  const refunds = change.props.refunds.map((current) =>
    current.no === refund.no ? refund : current
  );
  change.props = { ...change.props, refunds };
}

// Una nota escrita por una persona: en blanco o ausente es null; `ok` es falso si pasa de 300.
export function refundNote(raw: string | null | undefined): { value: string | null; ok: boolean } {
  if (raw === null || raw === undefined) return { value: null, ok: true };
  const parsed = DispatchText.parse(raw, NOTE_MAX);
  if (parsed !== null) return { value: parsed.value, ok: true };
  return { value: null, ok: cleanText(raw).length === 0 };
}

// Un monto en centavos: un entero de `min` a `max`.
export const validCents = (cents: number | null | undefined, min: number, max: number): boolean =>
  typeof cents === 'number' && Number.isInteger(cents) && cents >= min && cents <= max;

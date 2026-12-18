import { laPazDay, money, type AttentionReason, type Order, type OrderLine, type RestockState } from './orders';

// Las devoluciones de un pedido (order-refunds, D4 y D7): los tipos tal como los manda la API, los textos por motivo
// y por medio, y las cuentas que comparten la página del pedido y la lista. Todo es puro.

export type RefundKind = 'RETURN' | 'UNUSED' | 'PAIRS' | 'EXTRA';
export type RefundStatus = 'DUE' | 'DONE' | 'VOID';
export type RefundMethod = 'QR' | 'TRANSFER' | 'CASH';

// Una línea de una devolución de pares. `state` es nulo si el par no vuelve a la venta.
export interface RefundLine {
  lineNo: number;
  units: number;
  restock: boolean;
  state: RestockState | null;
}

// `refunds[]` del pedido del personal (D4). Lo que no aplica llega nulo; las personas son ids.
export interface Refund {
  no: number;
  kind: RefundKind;
  status: RefundStatus;
  amountCents: number;
  note: string | null;
  openedAt: string;
  openedBy: string | null;
  afterDelivery: boolean;
  returnedCents: number | null;
  method: RefundMethod | null;
  doneNote: string | null;
  doneAt: string | null;
  doneBy: string | null;
  voidNote: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  lines: RefundLine[];
}

// Lo que debe una fila de `GET /orders`: la suma de sus devoluciones por devolver y desde cuándo.
export interface RefundDue {
  cents: number;
  since: string;
}

// Los cuerpos de las rutas (D4).
export interface OpenRefundBody {
  no: number;
  kind: 'PAIRS' | 'EXTRA';
  lines?: { lineNo: number; units: number; restock: boolean }[];
  amountCents?: number;
  note?: string;
}

export interface SettleRefundBody {
  amountCents: number;
  method: RefundMethod;
  note?: string;
  key: string;
}

export interface VoidRefundBody {
  note: string;
  key: string;
}

export const REFUND_METHODS: readonly RefundMethod[] = ['QR', 'TRANSFER', 'CASH'];

// El medio como opción y dentro de una frase: «Devuelto Bs 280,00 por QR».
export const METHOD_TEXT: Record<RefundMethod, string> = { QR: 'QR', TRANSFER: 'Transferencia', CASH: 'Efectivo' };
export const METHOD_PHRASE: Record<RefundMethod, string> = {
  QR: 'por QR',
  TRANSFER: 'por transferencia',
  CASH: 'en efectivo',
};

// Los dos motivos que abre una persona, como opciones de la hoja de anotar.
export const OPEN_KIND_TEXT: Record<'PAIRS' | 'EXTRA', string> = {
  PAIRS: 'Un par no sale o lo devolvió',
  EXTRA: 'Otro motivo',
};

// El motivo en el historial, que no sabe si el pedido estaba cancelado o rechazado.
export const KIND_HISTORY_TEXT: Record<RefundKind, string> = {
  RETURN: 'Pedido cerrado',
  UNUSED: 'Pago de un pedido cerrado',
  PAIRS: 'Un par',
  EXTRA: 'Otro motivo',
};

export const NOTHING_DUE = 'No había nada que devolver';
export const EMPTY_REFUNDS = 'No hay dinero por devolver';

export const isLive = (refund: Pick<Refund, 'status'>): boolean => refund.status !== 'VOID';

// ---------------------------------------------------------------------------------------------------------
// Cuentas

// Los pares de una línea que todavía van en el pedido: los apartados con una devolución viva no cuentan.
export const unitsLeft = (line: Pick<OrderLine, 'units' | 'outUnits'>): number => line.units - (line.outUnits ?? 0);

// El precio de los pares que quedan: lo que se devuelve al cerrar.
export const pairsCents = (lines: Pick<OrderLine, 'units' | 'outUnits' | 'priceCents'>[]): number =>
  lines.reduce((sum, line) => sum + unitsLeft(line) * line.priceCents, 0);

// El `no` de una devolución nueva: el mayor del pedido más 1, contando las quitadas.
export const nextRefundNo = (refunds: Pick<Refund, 'no'>[]): number =>
  refunds.reduce((top, refund) => Math.max(top, refund.no), 0) + 1;

// Hay una devolución de pares viva abierta después de la entrega: el pedido no vuelve un paso.
export const returnedAfterDelivery = (refunds: Refund[]): boolean =>
  refunds.some((refund) => refund.kind === 'PAIRS' && isLive(refund) && refund.afterDelivery);

const OPEN_CASE: readonly AttentionReason[] = ['CANCELLED_WITH_PAYMENT', 'PAYMENT_ON_CLOSED_ORDER'];

// Las que se ven en el bloque: las vivas; de las quitadas, la última si todas lo están, y la `UNUSED` mientras el
// caso de atención siga abierto (D7).
export function shownRefunds(order: Pick<Order, 'refunds' | 'attentionReason'>): Refund[] {
  const sorted = [...order.refunds].sort((a, b) => a.no - b.no);
  const caseOpen = order.attentionReason !== null && OPEN_CASE.includes(order.attentionReason);
  const last = sorted.some(isLive) ? undefined : sorted.at(-1);
  return sorted.filter((refund) => isLive(refund) || refund === last || (caseOpen && refund.kind === 'UNUSED'));
}

// La por devolver más antigua: la única con «Registrar devolución» principal.
export function oldestDue(refunds: Refund[]): Refund | null {
  const due = refunds.filter((refund) => refund.status === 'DUE');
  return due.reduce<Refund | null>((old, refund) => (!old || refund.openedAt < old.openedAt ? refund : old), null);
}

// ---------------------------------------------------------------------------------------------------------
// Montos

const PLAIN = /^(\d+)(?:[.,](\d{1,2}))?$/;
const GROUPED = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/;

// Un monto escrito a mano, en centavos: «250,50» y «250.50» son 25050; «1.250,00», «1250,00» y «1.250» son 125000.
// Letras, tres decimales o «1,250» no valen: nulo.
export function parseMoney(text: string): number | null {
  const match = PLAIN.exec(text.trim()) ?? GROUPED.exec(text.trim());
  if (!match) return null;
  const whole = Number((match[1] ?? '').replaceAll('.', ''));
  const cents = Number((match[2] ?? '').padEnd(2, '0'));
  const total = whole * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

// El monto ya puesto en un campo: «280,00».
export const moneyInput = (cents: number): string => (cents / 100).toFixed(2).replace('.', ',');

// ---------------------------------------------------------------------------------------------------------
// Fechas, en días de Bolivia

const DAY_MS = 86_400_000;
const dayNumber = (value: string | number): number => Date.parse(`${laPazDay(value)}T00:00:00Z`) / DAY_MS;

// Cuántos días de La Paz pasaron desde `since`, con la hora del servidor y no la del teléfono.
export const daysSince = (since: string, serverNow: string | number): number =>
  Math.max(0, Math.round(dayNumber(serverNow) - dayNumber(since)));

// «desde hoy», «desde ayer» o «hace N días».
export function sinceText(since: string, serverNow: string | number): string {
  const days = daysSince(since, serverNow);
  if (days === 0) return 'desde hoy';
  return days === 1 ? 'desde ayer' : `hace ${days} días`;
}

// «17/12» en La Paz.
export function dayMonth(iso: string): string {
  const [, month, day] = laPazDay(iso).split('-');
  return `${day}/${month}`;
}

// ---------------------------------------------------------------------------------------------------------
// Textos del bloque

// «Mocasín 37 café»: el modelo, la talla y el color.
export const pairName = (line: Pick<OrderLine, 'productName' | 'size' | 'color'>): string =>
  [line.productName, line.size, line.color].filter(Boolean).join(' ');

const list = new Intl.ListFormat('es', { type: 'conjunction' });

function refundLineText(refundLine: RefundLine, lines: OrderLine[]): string {
  const line = lines.find((item) => item.lineNo === refundLine.lineNo);
  if (!line) return `Línea ${refundLine.lineNo}`;
  const pairs = `${refundLine.units} ${refundLine.units === 1 ? 'par' : 'pares'}`;
  if (refundLine.units < line.units) return `${pairName(line)}, ${pairs} de ${line.units}`;
  return refundLine.units > 1 ? `${pairName(line)}, ${pairs}` : pairName(line);
}

// Los pares de una devolución: «Mocasín 37 café» o «Mocasín 37 café, 1 par de 2».
export const pairsText = (refund: Pick<Refund, 'lines'>, lines: OrderLine[]): string =>
  list.format(refund.lines.map((refundLine) => refundLineText(refundLine, lines)));

// Por qué se devuelve, como lo dice el bloque.
export function reasonText(refund: Refund, order: Pick<Order, 'status' | 'lines'>): string {
  if (refund.kind === 'RETURN') return 'Pedido cerrado';
  if (refund.kind === 'UNUSED') {
    return order.status === 'REJECTED' ? 'Pagó un pedido rechazado' : 'Pagó un pedido cancelado';
  }
  return refund.kind === 'PAIRS' ? pairsText(refund, order.lines) : (refund.note ?? 'Otro motivo');
}

// «Por devolver Bs 280,00», «Devuelto Bs 250,00 de Bs 280,00 por QR» o «No había nada que devolver».
export function refundStateText(refund: Refund): string {
  if (refund.status === 'VOID') return NOTHING_DUE;
  if (refund.status === 'DUE') return `Por devolver ${money(refund.amountCents)}`;
  const returned = refund.returnedCents ?? refund.amountCents;
  const how = refund.method ? ` ${METHOD_PHRASE[refund.method]}` : '';
  const of = returned < refund.amountCents ? ` de ${money(refund.amountCents)}` : '';
  return `Devuelto ${money(returned)}${of}${how}`;
}

// La fecha que dice el bloque: «desde el 17/12» por devolver, «el 17/12» devuelta o quitada.
export function refundDateText(refund: Refund): string {
  if (refund.status === 'DUE') return `desde el ${dayMonth(refund.openedAt)}`;
  const at = refund.status === 'DONE' ? refund.doneAt : refund.voidedAt;
  return at ? `el ${dayMonth(at)}` : '';
}

// La nota que acompaña su estado: la del registro, la de la quita o, por devolver, la de la apertura (salvo en
// «Otro motivo», donde la nota ya es el motivo).
export function refundNoteText(refund: Refund): string | null {
  if (refund.status === 'DONE') return refund.doneNote;
  if (refund.status === 'VOID') return refund.voidNote;
  return refund.kind === 'EXTRA' ? null : refund.note;
}

const QR_ASK = 'Para devolverte tu dinero, mándanos por aquí tu QR o dinos cómo prefieres recibirlo.';

// «Pedirle su QR»: el chat con el texto escrito, sin enviarlo.
export function qrChatLink(order: Pick<Order, 'code' | 'contact'>): string {
  const { phone, name, recipientName } = order.contact;
  const who = name || recipientName;
  const text = `Hola${who ? ` ${who}` : ''}, te escribimos por tu pedido ${order.code}. ${QR_ASK}`;
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

// A quién se le devuelve en las ventanas: «Ana», o «la clienta» si no hay nombre.
export const payeeName = (order: Pick<Order, 'contact'>): string => order.contact.name || 'la clienta';

// ---------------------------------------------------------------------------------------------------------
// El historial: `detail` es `<código> <centavos>` y, si hay nota, `: <nota>` (D4)

export interface RefundDetail {
  code: string;
  cents: number | null;
  note: string | null;
}

export function readRefundDetail(detail: string | null): RefundDetail {
  const text = detail ?? '';
  const cut = text.indexOf(': ');
  const head = cut < 0 ? text : text.slice(0, cut);
  const [code = '', cents] = head.split(' ');
  const value = Number(cents);
  return { code, cents: cents && Number.isInteger(value) ? value : null, note: cut < 0 ? null : text.slice(cut + 2) };
}

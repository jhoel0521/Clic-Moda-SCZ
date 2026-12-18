import { laPazTime } from './customer-accounts';
import {
  dayAndTime,
  laPazDay,
  money,
  type DeliveryMode,
  type DeliveryStatus,
  type Order,
  type OrderProblem,
  type ProblemKind,
  type RestockState,
  type ReturnReason,
} from './orders';
import {
  KIND_HISTORY_TEXT,
  METHOD_PHRASE,
  NOTHING_DUE,
  readRefundDetail,
  returnedAfterDelivery,
  type RefundDetail,
} from './refunds';

// Los pasos de la entrega, los textos de cada uno, lo que se ofrece en cada paso y el historial (D1, D8).
// Todo es puro: el tablero y la página del pedido lo comparten y no repiten ningún texto.

export const STEP_TEXT: Record<DeliveryStatus, string> = {
  PENDING: 'Por preparar',
  PREPARED: 'Listo',
  SENT: 'En camino',
  DELIVERED: 'Entregado',
  RETURNED: 'Cerrado con devolución',
};

// Modalidad en el panel; en la tienda se llaman distinto.
export const MODE_TEXT: Record<DeliveryMode, string> = {
  PICKUP: 'Recojo',
  DELIVERY: 'Yango',
  TERMINAL: 'Terminal',
};

// El orden en que se ofrecen al elegir la modalidad.
export const MODES: readonly DeliveryMode[] = ['PICKUP', 'DELIVERY', 'TERMINAL'];

export const MISSING_ADDRESS_ROW = 'Falta la dirección de entrega';
export const MISSING_ADDRESS_PAGE = 'Falta la dirección de entrega. Pídela por el chat.';
export const NO_APPOINTMENT = 'Sin cita';

// ---------------------------------------------------------------------------------------------------------
// De qué pedido se habla: la página lo arma desde `Order` y el tablero desde su ítem.

export interface StepSubject {
  deliveryMode: DeliveryMode;
  deliveryStatus: DeliveryStatus;
  preparedAt: string | null;
  sentAt: string | null;
  // El ítem del tablero no la trae: ahí nunca hay un entregado.
  deliveredAt?: string | null;
  problem: OrderProblem | null;
  // Pedido a domicilio sin dirección de entrega.
  missingAddress: boolean;
  // Tiene un par devuelto después de la entrega: no vuelve un paso. El tablero no lo pone.
  afterDelivery?: boolean;
}

// Nulo si el pedido no está pagado: sin pago no hay pasos de entrega.
export function subjectOfOrder(order: Order): StepSubject | null {
  if (order.status !== 'PAID') return null;
  return {
    deliveryMode: order.deliveryMode,
    deliveryStatus: order.deliveryStatus,
    preparedAt: order.preparedAt,
    sentAt: order.sentAt,
    deliveredAt: order.deliveredAt,
    problem: order.problem,
    missingAddress: order.deliveryMode === 'DELIVERY' && !order.contact.deliveryAddress,
    afterDelivery: returnedAfterDelivery(order.refunds),
  };
}

export interface BoardSubjectSource {
  deliveryMode: DeliveryMode;
  deliveryStatus: DeliveryStatus;
  preparedAt: string | null;
  sentAt: string | null;
  problem: OrderProblem | null;
  missing: 'ADDRESS' | null;
}

export const subjectOfItem = (item: BoardSubjectSource): StepSubject => ({
  deliveryMode: item.deliveryMode,
  deliveryStatus: item.deliveryStatus,
  preparedAt: item.preparedAt,
  sentAt: item.sentAt,
  problem: item.problem,
  missingAddress: item.missing === 'ADDRESS',
});

// ---------------------------------------------------------------------------------------------------------
// Acción siguiente

// Las rutas `POST /orders/:id/<ruta>` que avanzan un paso.
export type AdvanceRoute = 'prepared' | 'sent' | 'delivered';

export interface AdvanceAction {
  kind: 'advance';
  route: AdvanceRoute;
  label: string; // «Listo», «Salió» o «Entregado»
  to: DeliveryStatus; // el paso en que queda el pedido
}

const PREPARE: AdvanceAction = { kind: 'advance', route: 'prepared', label: 'Listo', to: 'PREPARED' };
const SEND: AdvanceAction = { kind: 'advance', route: 'sent', label: 'Salió', to: 'SENT' };
const DELIVER: AdvanceAction = { kind: 'advance', route: 'delivered', label: 'Entregado', to: 'DELIVERED' };

// El paso que sigue en el recorrido de su modalidad (D1); nulo si ya terminó. No mira problemas ni la dirección.
export function advanceOf(subject: Pick<StepSubject, 'deliveryMode' | 'deliveryStatus'>): AdvanceAction | null {
  if (subject.deliveryStatus === 'PENDING') return PREPARE;
  if (subject.deliveryStatus === 'PREPARED') return subject.deliveryMode === 'PICKUP' ? DELIVER : SEND;
  return subject.deliveryStatus === 'SENT' ? DELIVER : null;
}

export type MainAction = AdvanceAction | { kind: 'address'; label: string } | { kind: 'solve'; label: string };

const ADDRESS_ACTION: MainAction = { kind: 'address', label: 'Agregar dirección de entrega' };
const SOLVE_ACTION: MainAction = { kind: 'solve', label: 'Ya se resolvió' };

// La única acción principal de la página del pedido; nula si no hay (entregado o cerrado).
// Con un problema abierto, «Ya se resolvió»; sin dirección, «Agregar dirección de entrega».
export function mainAction(subject: StepSubject): MainAction | null {
  const advance = advanceOf(subject);
  if (!advance) return null;
  if (subject.problem) return SOLVE_ACTION;
  return subject.deliveryStatus === 'PENDING' && subject.missingAddress ? ADDRESS_ACTION : advance;
}

export type CardAction = AdvanceAction | { kind: 'view'; label: string };

const VIEW_ACTION: CardAction = { kind: 'view', label: 'Ver' };

// El botón de la tarjeta: el paso, o «Ver» si el pedido no puede avanzar desde ahí (problema o sin dirección).
export function cardAction(subject: StepSubject): CardAction | null {
  const main = mainAction(subject);
  if (!main) return null;
  return main.kind === 'advance' ? main : VIEW_ACTION;
}

const DONE_TEXT: Record<AdvanceRoute, string> = { prepared: 'listo', sent: 'salió', delivered: 'entregado' };

// El mensaje breve tras un paso: «A-0012 listo».
export const doneMessage = (code: string, route: AdvanceRoute): string => `${code} ${DONE_TEXT[route]}`;

// Lo que se anuncia a los lectores de pantalla en la página: «Pedido A-0012 listo».
export const announcement = (code: string, route: AdvanceRoute): string => `Pedido ${doneMessage(code, route)}`;

// ---------------------------------------------------------------------------------------------------------
// Volver un paso

export interface BackAction {
  from: DeliveryStatus; // el paso que se deja
  at: string; // la hora de ese paso, tal como la guardó la API
  to: DeliveryStatus; // el paso en que queda
  label: string; // «Volver a Por preparar», «Volver a Listo» o «Volver a En camino»
}

// El paso anterior de un entregado es «En camino» si hay hora de salida; si no (un recojo, o un pedido a domicilio
// entregado antes de «En camino»), «Listo» (D1).
function previousOf(subject: StepSubject): DeliveryStatus | null {
  if (subject.deliveryStatus === 'PREPARED') return 'PENDING';
  if (subject.deliveryStatus === 'SENT') return 'PREPARED';
  if (subject.deliveryStatus !== 'DELIVERED') return null;
  return subject.sentAt ? 'SENT' : 'PREPARED';
}

function timeOfStep(subject: StepSubject): string | null {
  if (subject.deliveryStatus === 'PREPARED') return subject.preparedAt;
  if (subject.deliveryStatus === 'SENT') return subject.sentAt;
  return subject.deliveredAt ?? null;
}

// Nula en «Por preparar», en un cerrado con devolución, si falta la hora del paso (sin ella la API no deja volver) o
// si un par se devolvió después de la entrega (el pedido se entregó).
export function backAction(subject: StepSubject): BackAction | null {
  if (subject.afterDelivery) return null;
  const to = previousOf(subject);
  const at = timeOfStep(subject);
  if (!to || !at) return null;
  return { from: subject.deliveryStatus, at, to, label: `Volver a ${STEP_TEXT[to]}` };
}

// El cuerpo de `POST /orders/:id/step-back`.
export const stepBackBody = (back: Pick<BackAction, 'from' | 'at'>): { from: DeliveryStatus; at: string } => ({
  from: back.from,
  at: back.at,
});

// «A-0012 volvió a Por preparar»
export const backMessage = (code: string, to: DeliveryStatus): string => `${code} volvió a ${STEP_TEXT[to]}`;

// Otra persona lo movió antes: «A-0012 ya está En camino».
export const alreadyMessage = (code: string, status: DeliveryStatus): string => `${code} ya está ${STEP_TEXT[status]}`;

// ---------------------------------------------------------------------------------------------------------
// La línea de pasos de la página

export interface StepMark {
  key: 'PAID' | DeliveryStatus;
  label: string;
  state: 'done' | 'current' | 'todo';
}

const mark = (key: StepMark['key'], state: StepMark['state']): StepMark => ({
  key,
  label: key === 'PAID' ? 'Pagado' : STEP_TEXT[key],
  state,
});

function closedMarks(subject: StepSubject): StepMark[] {
  const marks = [mark('PAID', 'done')];
  if (subject.preparedAt) marks.push(mark('PREPARED', 'done'));
  if (subject.sentAt) marks.push(mark('SENT', 'done'));
  return [...marks, mark('RETURNED', 'current')];
}

// «Pagado» y los pasos desde «Listo» (sin «En camino» en un recojo), con el actual marcado. Un pedido cerrado
// con devolución muestra solo los que hizo y termina en «Cerrado con devolución».
export function stepsLine(subject: StepSubject): StepMark[] {
  if (subject.deliveryStatus === 'RETURNED') return closedMarks(subject);
  const path: DeliveryStatus[] =
    subject.deliveryMode === 'PICKUP' ? ['PREPARED', 'DELIVERED'] : ['PREPARED', 'SENT', 'DELIVERED'];
  const current = subject.deliveryStatus === 'PENDING' ? -1 : path.indexOf(subject.deliveryStatus);
  const stateAt = (index: number): StepMark['state'] => {
    if (index === current) return 'current';
    return index < current ? 'done' : 'todo';
  };
  return [mark('PAID', current === -1 ? 'current' : 'done'), ...path.map((step, index) => mark(step, stateAt(index)))];
}

// ---------------------------------------------------------------------------------------------------------
// Entrega: modalidad, cita y datos

const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

const weekdayOf = (day: string): string => {
  const [year, month, date] = day.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1)).getUTCDay()] ?? '';
};

// «Hoy 15:00», «Mañana 15:00» o «Vie 19/12 15:00» en la hora de La Paz; «Sin cita» si no hay.
// `now` sale del reloj del servidor, no del teléfono.
export function pickupText(pickupAt: string | null, now: number): string {
  if (!pickupAt) return NO_APPOINTMENT;
  const day = laPazDay(pickupAt);
  const time = laPazTime(pickupAt);
  if (day === laPazDay(now)) return `Hoy ${time}`;
  if (day === laPazDay(now + 86_400_000)) return `Mañana ${time}`;
  const [, month, date] = day.split('-');
  return `${weekdayOf(day)} ${date}/${month} ${time}`;
}

export interface ModeSource {
  deliveryMode: DeliveryMode;
  pickupAt: string | null;
  contact: { deliveryAddress: string | null; city: string | null };
}

// La modalidad en la fila de «Pedidos»: «Recojo · 19/12, 15:00», «Yango · <dirección de entrega>»,
// «Terminal · Cochabamba». Sin el dato, solo la modalidad (la falta de dirección se dice aparte).
export function modeLine(order: ModeSource): string {
  const name = MODE_TEXT[order.deliveryMode];
  const detail = {
    PICKUP: order.pickupAt ? dayAndTime(order.pickupAt) : null,
    DELIVERY: order.contact.deliveryAddress,
    TERMINAL: order.contact.city,
  }[order.deliveryMode];
  return detail ? `${name} · ${detail}` : name;
}

// Los nombres de lo que cambió en una entrega, como los guarda el historial (`DELIVERY_CHANGED`).
export const DELIVERY_DATA_TEXT: Record<string, string> = {
  mode: 'modalidad',
  address: 'dirección de entrega',
  city: 'ciudad',
  recipientName: 'quién recibe',
  recipientPhone: 'teléfono de quien recibe',
  pickupAt: 'cita',
};

// ---------------------------------------------------------------------------------------------------------
// Problemas y motivos de cierre

export const PROBLEM_KINDS: readonly ProblemKind[] = ['PAIR_MISSING', 'PAIR_DAMAGED', 'NOT_RECEIVED', 'OTHER'];

export const PROBLEM_TEXT: Record<ProblemKind, string> = {
  PAIR_MISSING: 'El par no aparece',
  PAIR_DAMAGED: 'El par está dañado',
  NOT_RECEIVED: 'No lo recibieron',
  OTHER: 'Otro',
};

export const RETURN_REASONS: readonly ReturnReason[] = [
  'PAIR_MISSING',
  'PAIR_DAMAGED',
  'NOT_DELIVERED',
  'CUSTOMER_DECLINED',
  'OTHER',
];

export const RETURN_REASON_TEXT: Record<ReturnReason, string> = {
  PAIR_MISSING: 'El par no aparece',
  PAIR_DAMAGED: 'El par está dañado',
  NOT_DELIVERED: 'No se pudo entregar',
  CUSTOMER_DECLINED: 'Ya no lo quiere',
  OTHER: 'Otro',
};

// El problema en una línea: el tipo y, si hay, «. » y la nota.
export function problemLine(problem: Pick<OrderProblem, 'kind' | 'note'>): string {
  const kind = PROBLEM_TEXT[problem.kind] ?? problem.kind;
  return problem.note ? `${kind}. ${problem.note}` : kind;
}

// ---------------------------------------------------------------------------------------------------------
// Historial (`GET /orders/:id/history`)

export type HistoryKind =
  | 'PAID'
  | 'PREPARED'
  | 'SENT'
  | 'DELIVERED'
  | 'STEP_BACK'
  | 'DELIVERY_CHANGED'
  | 'PROBLEM'
  | 'PROBLEM_SOLVED'
  | 'RETURNED'
  | 'REFUND_DUE'
  | 'REFUND_DONE'
  | 'REFUND_BACK'
  | 'REFUND_VOID';

export interface HistoryEntry {
  kind: HistoryKind;
  detail: string | null;
  at: string;
  by: string; // un nombre o «Personal»
}

export interface OrderHistory {
  items: HistoryEntry[];
}

// `detail` es «<tipo>» o «<tipo>: <nota>»; la nota es lo que sigue al primer «: ».
export function splitDetail(detail: string | null): { head: string; note: string | null } {
  const text = detail ?? '';
  const cut = text.indexOf(': ');
  return cut < 0 ? { head: text, note: null } : { head: text.slice(0, cut), note: text.slice(cut + 2) };
}

const withNote = (text: string, note: string | null): string => (note ? `${text}. ${note}` : text);

const reasonOf = (head: string): string => (RETURN_REASON_TEXT as Record<string, string>)[head] ?? head;
const problemKindOf = (head: string): string => (PROBLEM_TEXT as Record<string, string>)[head] ?? head;
const stepOf = (head: string): string => (STEP_TEXT as Record<string, string>)[head] ?? head;
const dataNames = (detail: string | null): string =>
  (detail ?? '')
    .split(',')
    .map((name) => DELIVERY_DATA_TEXT[name.trim()] ?? name.trim())
    .join(', ');

type HistoryText = (detail: string | null) => string;

// Las devoluciones (D4): el código es el motivo, el medio o `VOID`; los centavos y la nota, los de ese cambio.
const amountOf = (detail: RefundDetail): string => (detail.cents === null ? '' : money(detail.cents));
const kindOf = (code: string): string => (KIND_HISTORY_TEXT as Record<string, string>)[code] ?? code;
const methodOf = (code: string): string => (METHOD_PHRASE as Record<string, string>)[code] ?? code;
const joined = (...parts: string[]): string => parts.filter(Boolean).join(' ');

const refundText =
  (text: (detail: RefundDetail) => string): HistoryText =>
  (detail) => {
    const read = readRefundDetail(detail);
    return withNote(text(read), read.note);
  };

// «Por devolver Bs 280,00: Pedido cerrado», «Devuelto Bs 280,00 por QR», «Se corrigió: Devuelto Bs 280,00 en
// efectivo», «Se corrigió: No había nada que devolver, Bs 280,00» y «No había nada que devolver: Otro motivo, Bs
// 280,00». Cada uno con su nota tras un punto.
const REFUND_HISTORY: Record<'REFUND_DUE' | 'REFUND_DONE' | 'REFUND_BACK' | 'REFUND_VOID', HistoryText> = {
  REFUND_DUE: refundText((read) => `${joined('Por devolver', amountOf(read))}: ${kindOf(read.code)}`),
  REFUND_DONE: refundText((read) => joined('Devuelto', amountOf(read), methodOf(read.code))),
  REFUND_BACK: refundText((read) =>
    read.code === 'VOID'
      ? `Se corrigió: ${NOTHING_DUE}, ${amountOf(read)}`
      : `Se corrigió: ${joined('Devuelto', amountOf(read), methodOf(read.code))}`
  ),
  REFUND_VOID: refundText((read) => `${NOTHING_DUE}: ${kindOf(read.code)}, ${amountOf(read)}`),
};

const HISTORY_TEXT: Record<HistoryKind, HistoryText> = {
  PAID: () => 'Pagado',
  PREPARED: () => 'Listo',
  SENT: () => 'En camino',
  DELIVERED: () => 'Entregado',
  STEP_BACK: (detail) => `Se deshizo: ${stepOf(splitDetail(detail).head)}`,
  DELIVERY_CHANGED: (detail) => `Cambió la entrega: ${dataNames(detail)}`,
  PROBLEM: (detail) => {
    const { head, note } = splitDetail(detail);
    return withNote(`Problema: ${problemKindOf(head)}`, note);
  },
  PROBLEM_SOLVED: (detail) => `Problema resuelto: ${problemKindOf(splitDetail(detail).head)}`,
  RETURNED: (detail) => {
    const { head, note } = splitDetail(detail);
    return withNote(`Cerrado con devolución: ${reasonOf(head)}`, note);
  },
  ...REFUND_HISTORY,
};

// El texto de una línea del historial, solo desde `kind` y `detail`. Un `kind` que el panel no conoce se lee
// como llegó, para no esconder un cambio.
export function historyText(entry: Pick<HistoryEntry, 'kind' | 'detail'>): string {
  const text = HISTORY_TEXT[entry.kind] as HistoryText | undefined;
  return text ? text(entry.detail) : (entry.detail ?? entry.kind);
}

// «10:20» si es de hoy y «15/12, 10:20» si no, en la hora de La Paz. `now` sale del reloj del servidor.
export function historyTime(at: string, now: number): string {
  return laPazDay(at) === laPazDay(now) ? laPazTime(at) : dayAndTime(at);
}

// ---------------------------------------------------------------------------------------------------------
// Si el par devuelto volvió a Inventario (un pedido cerrado con devolución)

export const RESTOCK_TEXT: Record<RestockState, string> = {
  APPLIED: 'Volvió a Inventario',
  PENDING: 'Registrándose…',
  FAILED:
    'No volvió a Inventario. Mira en Inventario si ya lo registraron; si no, regístralo como Devolución de cliente.',
};

export const NOT_RESTOCKED = 'No vuelve a la venta';

// Lo que se dice junto a una línea de un pedido cerrado: los pares marcados dicen dónde están; los demás, que no vuelven.
export function restockText(order: Pick<Order, 'returnedLines' | 'restock'>, lineNo: number): string {
  if (!order.returnedLines.includes(lineNo)) return NOT_RESTOCKED;
  const entry = order.restock.find((item) => item.lineNo === lineNo);
  return RESTOCK_TEXT[entry?.state ?? 'PENDING'];
}

// Mientras algún par se registra, la página se lee de nuevo cada 15 s.
export const restockPending = (order: Pick<Order, 'returnedLines' | 'restock'>): boolean =>
  order.returnedLines.some((lineNo) => {
    const state = order.restock.find((item) => item.lineNo === lineNo)?.state;
    return state === undefined || state === 'PENDING';
  });

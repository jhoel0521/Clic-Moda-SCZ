import { ApiError } from './client-api';
import { COLUMN_ORDER, handoffText, lastMessageText, type CaseColumn, type ChatState, type LastMessage } from './chats';
import { laPazTime } from './customer-accounts';
import { dayAndTime, money } from './orders';

// Lo que el panel lee de `GET /cases` y `GET /cases/alerts` (D2 y D4 de admin-orders-crm).
export interface HeldOrder {
  id: string;
  code: string;
  totalCents: number;
  expiresAt: string | null;
}

export interface CaseCard {
  conversationId: string;
  contactName: string | null;
  contactPhone: string;
  state: ChatState;
  column: CaseColumn;
  reason: string | null;
  takenBy: { id: string; name: string } | null;
  waitingSince: string | null;
  lastMessage: LastMessage | null;
  heldOrder: HeldOrder | null;
  retainedSale: { id: string; code: string } | null;
  draftId: string | null;
}

export interface CaseList {
  serverNow: string;
  counts: Record<CaseColumn, number>;
  items: CaseCard[];
}

export interface AlertItem {
  conversationId: string;
  waitingSince: string;
}

export interface CaseAlerts {
  serverNow: string;
  unclaimed: AlertItem[];
}

export const UNCLAIMED_MINUTES = 5;
const MINUTE_MS = 60_000;

// Minutos enteros que lleva esperando a una persona, con la hora del servidor; nulo si no espera.
export function minutesWaiting(card: Pick<CaseCard, 'waitingSince'>, serverNow: string): number | null {
  if (!card.waitingSince) return null;
  const elapsed = new Date(serverNow).getTime() - new Date(card.waitingSince).getTime();
  return Math.max(0, Math.floor(elapsed / MINUTE_MS));
}

type Unclaimable = Pick<CaseCard, 'column' | 'takenBy' | 'waitingSince'>;

// Espera a una persona, nadie lo tomó y van 5 minutos o más.
export function isUnclaimedTooLong(card: Unclaimable, serverNow: string): boolean {
  const minutes = minutesWaiting(card, serverNow);
  return card.column === 'WAITING_PERSON' && !card.takenBy && minutes !== null && minutes >= UNCLAIMED_MINUTES;
}

// Un caso que vuelve a esperar tiene otro `waitingSince`: es otro aviso.
export const alertKey = (item: AlertItem): string => `${item.conversationId}@${item.waitingSince}`;

const overdueOf = (alerts: CaseAlerts): AlertItem[] =>
  alerts.unclaimed.filter((item) => (minutesWaiting(item, alerts.serverNow) ?? 0) >= UNCLAIMED_MINUTES);

// Los casos que cruzaron los 5 minutos en este sondeo. Sin sondeo anterior, todos los que ya van pasados.
export function newlyOverdue(prev: CaseAlerts | null, next: CaseAlerts): AlertItem[] {
  const before = new Set((prev ? overdueOf(prev) : []).map(alertKey));
  return overdueOf(next).filter((item) => !before.has(alertKey(item)));
}

export const overdueCount = (alerts: CaseAlerts): number => overdueOf(alerts).length;

export function alertText(count: number): string {
  if (count === 0) return '';
  return count === 1
    ? 'Hay 1 caso sin tomar hace más de 5 minutos'
    : `Hay ${count} casos sin tomar hace más de 5 minutos`;
}

const sinceText = (minutes: number): string => {
  if (minutes < 1) return 'hace menos de 1 min';
  return minutes < 60 ? `hace ${minutes} min` : `hace ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export const waitingLabel = (card: Pick<CaseCard, 'waitingSince'>, serverNow: string): string | null => {
  const minutes = minutesWaiting(card, serverNow);
  return minutes === null ? null : `Esperando ${sinceText(minutes)}`;
};

export const unclaimedLabel = (card: Pick<CaseCard, 'waitingSince'>, serverNow: string): string =>
  `Sin tomar ${sinceText(minutesWaiting(card, serverNow) ?? 0)}`;

export const ownerLabel = (card: Pick<CaseCard, 'takenBy'>): string =>
  card.takenBy ? `Tomado por ${card.takenBy.name}` : 'Sin tomar';

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' });

const nextDay = (key: string): string => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + 1)).toISOString().slice(0, 10);
};

// «Vence a las 18:30», «Vence mañana a las 10:00» o, más lejos, «Vence el 17/12 a las 10:00» (hora de La Paz).
export function expiresLabel(expiresAt: string | null, now: string): string | null {
  if (!expiresAt) return null;
  if (new Date(expiresAt).getTime() <= new Date(now).getTime()) return 'Ya venció';
  const day = dayKey.format(new Date(expiresAt));
  const today = dayKey.format(new Date(now));
  if (day === today) return `Vence a las ${laPazTime(expiresAt)}`;
  if (day === nextDay(today)) return `Vence mañana a las ${laPazTime(expiresAt)}`;
  return `Vence el ${dayAndTime(expiresAt).replace(', ', ' a las ')}`;
}

export const readAtLabel = (serverNow: string): string => `Datos de las ${laPazTime(serverNow)}`;
export const offlineLabel = (serverNow: string): string => `Sin conexión: datos de las ${laPazTime(serverNow)}`;

export const confirmQuestion = (order: Pick<HeldOrder, 'code' | 'totalCents'>): string =>
  `¿Confirmar el pago de ${order.code} por ${money(order.totalCents)}?`;

const NOTHING = 'No se confirmó nada';
const STATUS_TEXT: Record<string, (code: string) => string> = {
  EXPIRED: (c) => `${c} venció después de esa lectura. ${NOTHING}: ábrelo en Pedidos para registrar el pago tardío`,
  CANCELLED: (c) => `${c} ya no está apartado. ${NOTHING}`,
  REJECTED: (c) => `${c} ya no está apartado. ${NOTHING}`,
  CONFIRMING: (c) => `El pago de ${c} ya estaba confirmado`,
  PAID: (c) => `El pago de ${c} ya estaba confirmado`,
};

// El texto del diálogo cuando la API no confirmó: un 409 `ORDER_STATUS_CHANGED` por estado, o un 404.
// Nulo si el error no es de esos dos (se muestra el mensaje de la API).
export function confirmConflictText(orderCode: string, httpStatus: number, status: string | null): string | null {
  if (httpStatus === 404) return `${orderCode} ya no existe. ${NOTHING}`;
  if (httpStatus !== 409) return null;
  return (status && STATUS_TEXT[status]?.(orderCode)) || `El estado de ${orderCode} cambió. ${NOTHING}`;
}

export const takenAnnouncement = (previous: string | null): string =>
  previous ? `Ahora lo atiendes tú (lo tenía ${previous})` : 'Ahora lo atiendes tú';

export const WINDOW_CLOSED_TEXT = 'Pasaron más de 24 horas desde su último mensaje: escríbele desde la app de WhatsApp';
export const REVIEWED_TEXT = 'Otra persona ya revisó este borrador';

// El motivo de la tarjeta en palabras; en `PERSON`, `CLOSED`, `AGENT` y `HELD` solo si lo hay.
export function cardReason(card: Pick<CaseCard, 'column' | 'reason'>): string | null {
  if (card.column === 'WAITING_PERSON') return handoffText(card.reason);
  return card.reason ? handoffText(card.reason) : null;
}

export const cardLast = (card: Pick<CaseCard, 'lastMessage'>): string => lastMessageText({ last: card.lastMessage });

export interface CardActions {
  take: boolean;
  confirm: boolean;
  primary: 'take' | 'confirm' | null;
}

// «Tomar» si no lo tiene quien mira; «Confirmar pago» con un pedido apartado y permiso. Una sola acción principal.
export function cardActions(card: CaseCard, viewerId: string, canConfirm: boolean): CardActions {
  const take = card.state !== 'CLOSED' && card.takenBy?.id !== viewerId;
  const confirm = canConfirm && card.heldOrder !== null;
  const wantsTake = card.column === 'WAITING_PERSON' && take;
  const primary = wantsTake ? 'take' : card.column === 'HELD' && confirm ? 'confirm' : null;
  return { take, confirm, primary };
}

// Las tarjetas por columna; en «Espera» la que más lleva esperando va primero.
export function groupCards(items: CaseCard[]): Record<CaseColumn, CaseCard[]> {
  const groups = Object.fromEntries(COLUMN_ORDER.map((column) => [column, [] as CaseCard[]])) as Record<
    CaseColumn,
    CaseCard[]
  >;
  for (const card of items) groups[card.column].push(card);
  groups.WAITING_PERSON.sort((a, b) => (a.waitingSince ?? '').localeCompare(b.waitingSince ?? ''));
  return groups;
}

export const CASES_EMPTY: Record<CaseColumn, string> = {
  WAITING_PERSON: 'No hay chats que esperen a una persona',
  PERSON: 'Nadie está atendiendo un chat ahora',
  HELD: 'No hay pedidos apartados en espera de pago',
  AGENT: 'El agente no está atendiendo ningún chat',
  CLOSED: 'No hay chats cerrados en los últimos 7 días',
};

// Lo que anuncia la región viva del tablero: cuántos casos esperan sin dueño. Cambia solo si cambia ese número.
export function unclaimedCountText(cards: Pick<CaseCard, 'column' | 'takenBy'>[]): string {
  const count = cards.filter((card) => card.column === 'WAITING_PERSON' && !card.takenBy).length;
  if (count === 0) return '';
  return count === 1 ? '1 caso sin tomar' : `${count} casos sin tomar`;
}

export type RejectReason = 'WRONG_DATA' | 'TONE' | 'NOT_NEEDED' | 'OTHER';

export const REJECT_REASONS: { value: RejectReason; label: string }[] = [
  { value: 'WRONG_DATA', label: 'Dato equivocado' },
  { value: 'TONE', label: 'Tono' },
  { value: 'NOT_NEEDED', label: 'No hacía falta responder' },
  { value: 'OTHER', label: 'Otro' },
];

// El texto del error de un campo (`issues` de un 422 de la API); nulo si el error no es de ese campo.
export function issueOf(failure: unknown, field: string): string | null {
  const issues = failure instanceof ApiError ? failure.issues : [];
  return issues.find((issue) => issue.field === field)?.message ?? null;
}

// Un 409 de la ventana de 24 horas o de un borrador ya revisado tiene su texto; el resto, el de la API.
export function replyProblem(failure: unknown, fallback: string): string {
  if (failure instanceof ApiError && failure.code === 'CHAT_WINDOW_CLOSED') return WINDOW_CLOSED_TEXT;
  if (failure instanceof ApiError && failure.code === 'DRAFT_ALREADY_REVIEWED') return REVIEWED_TEXT;
  return fallback;
}

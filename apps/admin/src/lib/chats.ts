import { toE164Bo } from './phone';

// Lo que el panel lee de los chats del canal (D9 y D11 de whatsapp-channel) y los textos en español de la pantalla.
export type ChatState = 'AGENT' | 'WAITING_PERSON' | 'PERSON' | 'CLOSED';
export type Author = 'CUSTOMER' | 'AGENT' | 'STAFF' | 'SYSTEM';

export interface LastMessage {
  author: Author;
  body: string | null;
  hasAttachment: boolean;
  createdAt: string;
}

export interface Chat {
  id: string;
  channel: string;
  contactPhone: string;
  contactName: string | null;
  state: ChatState;
  handoffReason: string | null;
  stateSince: string;
  lastInboundAt: string | null;
  // El último mensaje de la lista (`last` en la API).
  last?: LastMessage | null;
}

export interface ChatList {
  items: Chat[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Attachment {
  id: string;
  contentType: string;
  sizeBytes: number;
}

export interface ChatMessage {
  id: string;
  seq: number;
  direction: 'IN' | 'OUT';
  author: Author;
  body: string | null;
  attachment: Attachment | null;
  status: string;
  failure: string | null;
  createdAt: string;
  sentAt: string | null;
}

export const STATE_TEXT: Record<ChatState, string> = {
  AGENT: 'Agente atendiendo',
  WAITING_PERSON: 'Espera a una persona',
  PERSON: 'Persona atendiendo',
  CLOSED: 'Cerrado',
};

export const HANDOFF_TEXT: Record<string, string> = {
  ATTACHMENT: 'Mandó un adjunto',
  AGENT_OFF: 'Agente apagado',
  SEND_FAILED: 'Un mensaje no salió',
  SEND_UNKNOWN: 'No se sabe si un mensaje salió',
  PROCESSING_FAILED: 'No se pudo procesar un mensaje',
  RESPONDER: 'Lo deriva el sistema',
  ASKED_FOR_PERSON: 'Pidió hablar con una persona',
  COMPLAINT: 'Reclamo',
  CALL_REQUESTED: 'Pidió una llamada',
  OUT_OF_RULES: 'Fuera de las reglas del agente',
  RULE_BREAK_ATTEMPT: 'Intentó que el agente se salte una regla',
  VALIDATOR_BLOCKED: 'El validador frenó una respuesta',
  STEP_LIMIT: 'El agente dio demasiados pasos',
  DAILY_LIMIT: 'Llegó al límite de mensajes del día',
  RATE_LIMIT: 'Demasiados mensajes a la vez',
  SPEND_CAP: 'Se llegó al tope de gasto del mes',
  MODEL_FAILED: 'El modelo no respondió',
  MODEL_OFF: 'El agente está apagado',
  INVALID_TOOL_ARGS: 'El modelo pidió algo inválido',
  ORDER_NOT_FOUND: 'No encontró el pedido con este número',
  // Solo en las tarjetas del tablero de casos.
  DRAFT_PENDING: 'Borrador por aprobar',
  SALE_NOT_APPLIED: 'La venta de un pago no se aplicó',
};

export const AUTHOR_TEXT: Record<Author, string> = {
  CUSTOMER: 'Clienta',
  AGENT: 'Agente',
  STAFF: 'Persona',
  SYSTEM: 'Sistema',
};

const OTHER_REASON = 'Otro motivo';

// El motivo de una derivación en palabras; uno desconocido no rompe la pantalla.
export const handoffText = (reason: string | null): string =>
  reason ? (HANDOFF_TEXT[reason] ?? OTHER_REASON) : HANDOFF_TEXT.RESPONDER;

// «Espera a una persona: <motivo>» solo cuando espera; los demás estados van sin motivo.
export function stateText(chat: Pick<Chat, 'state' | 'handoffReason'>): string {
  if (chat.state !== 'WAITING_PERSON') return STATE_TEXT[chat.state];
  return `${STATE_TEXT.WAITING_PERSON}: ${handoffText(chat.handoffReason)}`;
}

const OUTBOUND_TEXT: Record<string, string> = {
  PENDING: 'Enviando…',
  SENDING: 'Enviando…',
  UNKNOWN: 'No se sabe si salió',
  FAILED: 'No salió',
  DISCARDED: 'Descartado: el chat estaba en pausa',
  DRAFT: 'Borrador',
};

// El estado de un saliente que no es `SENT`, en palabras; los entrantes y los enviados no llevan estado.
export function outboundStatusText(message: Pick<ChatMessage, 'direction' | 'status'>): string | null {
  if (message.direction !== 'OUT') return null;
  return OUTBOUND_TEXT[message.status] ?? null;
}

export const UNKNOWN_HINT = 'Revisa en WhatsApp antes de repetirlo';

export const outboundHintText = (message: Pick<ChatMessage, 'direction' | 'status'>): string | null =>
  message.direction === 'OUT' && message.status === 'UNKNOWN' ? UNKNOWN_HINT : null;

export const SIMULATOR_NOTE = 'Simulador: nada de esto sale a WhatsApp';
export const FILE_ERROR = 'Solo fotos JPG, PNG o WebP, o PDF, de hasta 5 MB';
export const PHONE_ERROR = 'Escribe un WhatsApp de 8 dígitos que empiece con 6 o 7';
export const SWITCH_OFF_QUESTION =
  '¿Apagar el agente? Los chats que esperan respuesta pasan a personas ahora; los demás, cuando la clienta escriba';
export const RETURN_QUESTION = '¿Devolver el chat al agente? Responderá cuando la clienta escriba';
export const CLOSE_QUESTION = '¿Cerrar el chat? Si la clienta vuelve a escribir, la atiende el agente';
export const SIMULATOR_OFF = 'El simulador está apagado en esta instalación';
export const NO_CHATS = 'Todavía no hay chats. Crea uno con “Nuevo chat”';

export const FILE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
export const FILE_MAX_BYTES = 5 * 1024 * 1024;

// Un archivo de otro tipo o de más de 5 MB no se envía; nulo si está bien.
export function fileProblem(file: { type: string; size: number }): string | null {
  const okType = FILE_ACCEPT.split(',').includes(file.type);
  return okType && file.size <= FILE_MAX_BYTES ? null : FILE_ERROR;
}

// El teléfono del formulario a E.164; nulo si no es un WhatsApp boliviano.
export const chatPhone = (raw: string): string | null => toE164Bo(raw);

// Un id nuevo por envío; «Reenviar el último» repite el anterior para probar el duplicado.
export const newExternalId = (): string => crypto.randomUUID();

// `GET conversations/:id/messages` responde `{ messages }`; cualquier otra cosa es una lista vacía.
export function parseMessages(data: unknown): ChatMessage[] {
  const messages = (data as { messages?: unknown } | null)?.messages;
  return Array.isArray(messages) ? (messages as ChatMessage[]) : [];
}

// Suma los mensajes nuevos por id y deja todos en el orden de llegada (`seq`).
export function mergeMessages(known: ChatMessage[], fresh: ChatMessage[]): ChatMessage[] {
  const byId = new Map(known.map((message) => [message.id, message]));
  for (const message of fresh) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

export const lastSeq = (messages: ChatMessage[]): number => messages.reduce((top, m) => Math.max(top, m.seq), 0);

// La API devuelve hasta 100 mensajes por llamada.
export const MESSAGES_PAGE_SIZE = 100;
const MAX_PAGES = 50;

// Desde dónde pedir al sondear. `top` es el `seq` más alto que devolvió un sondeo, nunca el de un mensaje que
// solo agregó el panel al enviar: la respuesta del agente puede traer un `seq` menor y se saltaría para siempre.
// Los salientes en camino pueden cambiar de estado, así que se vuelve a pedir desde el primero.
export function pollCursor(messages: ChatMessage[], top: number): number {
  const open = messages.filter((m) => m.direction === 'OUT' && ['PENDING', 'SENDING'].includes(m.status));
  return open.length > 0 ? Math.min(top, Math.min(...open.map((m) => m.seq)) - 1) : top;
}

export interface Feed {
  messages: ChatMessage[];
  // El `seq` más alto que devolvió un sondeo.
  top: number;
  loaded: boolean;
}

export const EMPTY_FEED: Feed = { messages: [], top: 0, loaded: false };

export interface Pulled {
  feed: Feed;
  announce: string;
}

// Un sondeo completo: pide páginas hasta que una llega con menos de 100 mensajes, así un chat largo queda
// cargado entero antes de darlo por cargado y la región viva solo anuncia lo posterior a esa carga.
export async function pullMessages(feed: Feed, fetchPage: (after: number) => Promise<unknown>): Promise<Pulled> {
  let messages = feed.messages;
  let top = feed.top;
  let after = pollCursor(messages, top);
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const fresh = parseMessages(await fetchPage(after));
    messages = mergeMessages(messages, fresh);
    top = Math.max(top, lastSeq(fresh));
    after = Math.max(after, lastSeq(fresh));
    if (fresh.length < MESSAGES_PAGE_SIZE) break;
  }
  const announce = feed.loaded ? announcement(feed.messages, messages) : '';
  return { feed: { messages, top, loaded: true }, announce };
}

// Quien mira escribe como clienta y como persona: solo lo que contesta el agente o el sistema se anuncia.
export function announcement(known: ChatMessage[], fresh: ChatMessage[]): string {
  const seen = new Set(known.map((message) => message.id));
  const replies = fresh.filter((m) => !seen.has(m.id) && (m.author === 'AGENT' || m.author === 'SYSTEM'));
  return replies.map((m) => `${AUTHOR_TEXT[m.author]}: ${m.body ?? 'mandó un adjunto'}`).join('. ');
}

// Último mensaje de un chat en la lista: autor y texto, o «Adjunto».
export function lastMessageText(chat: Pick<Chat, 'last'>): string {
  const last = chat.last;
  if (!last) return 'Sin mensajes';
  return `${AUTHOR_TEXT[last.author]}: ${last.body ?? (last.hasAttachment ? 'Adjunto' : '')}`.trim();
}

export const attachmentUrl = (chatId: string, attachment: Attachment): string =>
  `/api/conversations/${chatId}/attachments/${attachment.id}`;

// Las cinco columnas del tablero de casos: el nombre completo y el corto de las pestañas del teléfono.
export type CaseColumn = 'AGENT' | 'WAITING_PERSON' | 'PERSON' | 'HELD' | 'CLOSED';

// En el orden de las pestañas: primero lo que pide a una persona.
export const COLUMN_ORDER: readonly CaseColumn[] = ['WAITING_PERSON', 'PERSON', 'HELD', 'AGENT', 'CLOSED'];

export const COLUMN_TEXT: Record<CaseColumn, string> = {
  WAITING_PERSON: 'Espera a una persona',
  PERSON: 'Persona atendiendo',
  HELD: 'Apartado en espera de pago',
  AGENT: 'Agente atendiendo',
  CLOSED: 'Cerrado',
};

export const COLUMN_SHORT: Record<CaseColumn, string> = {
  WAITING_PERSON: 'Esperan',
  PERSON: 'Con persona',
  HELD: 'Apartados',
  AGENT: 'Agente',
  CLOSED: 'Cerrados',
};

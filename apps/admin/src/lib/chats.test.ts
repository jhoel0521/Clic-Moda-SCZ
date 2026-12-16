import { expect, it } from 'vitest';
import {
  announcement,
  COLUMN_ORDER,
  COLUMN_SHORT,
  COLUMN_TEXT,
  attachmentUrl,
  chatPhone,
  FILE_ERROR,
  EMPTY_FEED,
  fileProblem,
  HANDOFF_TEXT,
  handoffText,
  lastMessageText,
  lastSeq,
  mergeMessages,
  newExternalId,
  outboundHintText,
  outboundStatusText,
  MESSAGES_PAGE_SIZE,
  parseMessages,
  pollCursor,
  pullMessages,
  stateText,
  type ChatMessage,
} from './chats';

const message = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm1',
  seq: 1,
  direction: 'IN',
  author: 'CUSTOMER',
  body: 'Hola',
  attachment: null,
  status: 'DONE',
  failure: null,
  createdAt: '2026-12-15T10:00:00Z',
  sentAt: null,
  ...over,
});

it('SIM Handoff reasons — los seis motivos del canal tienen su texto', () => {
  expect(HANDOFF_TEXT).toMatchObject({
    ATTACHMENT: 'Mandó un adjunto',
    AGENT_OFF: 'Agente apagado',
    SEND_FAILED: 'Un mensaje no salió',
    SEND_UNKNOWN: 'No se sabe si un mensaje salió',
    PROCESSING_FAILED: 'No se pudo procesar un mensaje',
    RESPONDER: 'Lo deriva el sistema',
  });
});

it('SA Handoff reasons — el texto de cada motivo del agente y de las tarjetas', () => {
  const expected: Record<string, string> = {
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
    DRAFT_PENDING: 'Borrador por aprobar',
    SALE_NOT_APPLIED: 'La venta de un pago no se aplicó',
  };
  for (const [reason, text] of Object.entries(expected)) expect(handoffText(reason), reason).toBe(text);
  expect(handoffText('NUEVO')).toBe('Otro motivo');
  expect(handoffText(null)).toBe('Lo deriva el sistema');
});

it('estado del chat en palabras — con motivo solo cuando espera a una persona', () => {
  expect(stateText({ state: 'AGENT', handoffReason: null })).toBe('Agente atendiendo');
  expect(stateText({ state: 'PERSON', handoffReason: 'ATTACHMENT' })).toBe('Persona atendiendo');
  expect(stateText({ state: 'CLOSED', handoffReason: null })).toBe('Cerrado');
  expect(stateText({ state: 'WAITING_PERSON', handoffReason: 'ATTACHMENT' })).toBe(
    'Espera a una persona: Mandó un adjunto'
  );
  expect(stateText({ state: 'WAITING_PERSON', handoffReason: 'AGENT_OFF' })).toBe(
    'Espera a una persona: Agente apagado'
  );
});

it('estado del chat — un motivo desconocido o ausente no rompe el texto', () => {
  expect(stateText({ state: 'WAITING_PERSON', handoffReason: 'NUEVO' })).toBe('Espera a una persona: Otro motivo');
  expect(stateText({ state: 'WAITING_PERSON', handoffReason: null })).toBe(
    'Espera a una persona: Lo deriva el sistema'
  );
});

it('estado de un saliente — en palabras, y solo los que no son «enviado»', () => {
  const text = (status: string) => outboundStatusText({ direction: 'OUT', status });

  expect(text('PENDING')).toBe('Enviando…');
  expect(text('SENDING')).toBe('Enviando…');
  expect(text('UNKNOWN')).toBe('No se sabe si salió');
  expect(text('FAILED')).toBe('No salió');
  expect(text('DISCARDED')).toBe('Descartado: el chat estaba en pausa');
  expect(text('DRAFT')).toBe('Borrador');
  expect(text('SENT')).toBeNull();
  expect(outboundStatusText({ direction: 'IN', status: 'PENDING' })).toBeNull();
});

it('«No se sabe si salió» suma el aviso; los demás no', () => {
  expect(outboundHintText({ direction: 'OUT', status: 'UNKNOWN' })).toBe('Revisa en WhatsApp antes de repetirlo');
  expect(outboundHintText({ direction: 'OUT', status: 'FAILED' })).toBeNull();
});

it('SIM File too large — acepta fotos JPG, PNG, WebP y PDF de hasta 5 MB', () => {
  const mb = 1024 * 1024;

  expect(fileProblem({ type: 'image/png', size: 300 * 1024 })).toBeNull();
  expect(fileProblem({ type: 'application/pdf', size: 5 * mb })).toBeNull();
  expect(fileProblem({ type: 'application/pdf', size: 6 * mb })).toBe(FILE_ERROR);
  expect(fileProblem({ type: 'image/gif', size: 100 })).toBe('Solo fotos JPG, PNG o WebP, o PDF, de hasta 5 MB');
});

it('SIM Invalid WhatsApp — normaliza un WhatsApp boliviano y rechaza lo demás', () => {
  expect(chatPhone('7123 4567')).toBe('+59171234567');
  expect(chatPhone('123')).toBeNull();
});

it('newExternalId — da un id distinto en cada envío', () => {
  expect(newExternalId()).not.toBe(newExternalId());
  expect(newExternalId()).toMatch(/^[0-9a-f-]{36}$/);
});

it('parseMessages — lee la forma real de la API, { messages }, y nada más', () => {
  expect(parseMessages({ messages: [message()] })).toHaveLength(1);
  expect(parseMessages({ messages: [] })).toEqual([]);
  expect(parseMessages([message()])).toEqual([]);
  expect(parseMessages({ items: [message()] })).toEqual([]);
  expect(parseMessages(null)).toEqual([]);
});

it('mergeMessages — suma por id, reemplaza el que cambió de estado y ordena por seq', () => {
  const known = [message({ id: 'a', seq: 1 }), message({ id: 'b', seq: 2, direction: 'OUT', status: 'PENDING' })];
  const fresh = [message({ id: 'c', seq: 3 }), message({ id: 'b', seq: 2, direction: 'OUT', status: 'SENT' })];

  const merged = mergeMessages(known, fresh);

  expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'c']);
  expect(merged[1]?.status).toBe('SENT');
  expect(lastSeq(merged)).toBe(3);
  expect(lastSeq([])).toBe(0);
});

it('anuncio — solo lo que contestan el agente o el sistema y no estaba antes', () => {
  const known = [message({ id: 'a' })];
  const fresh = [
    message({ id: 'a' }),
    message({ id: 'b', seq: 2, author: 'CUSTOMER', body: 'Mío' }),
    message({ id: 'c', seq: 3, author: 'STAFF', direction: 'OUT', body: 'También mío' }),
    message({ id: 'd', seq: 4, author: 'SYSTEM', direction: 'OUT', body: 'Te atiende una persona' }),
  ];

  expect(announcement(known, fresh)).toBe('Sistema: Te atiende una persona');
  expect(announcement(fresh, fresh)).toBe('');
});

it('lista de chats — último mensaje con su autor, o «Adjunto»', () => {
  const at = '2026-12-15T10:00:00Z';

  expect(lastMessageText({ last: { author: 'CUSTOMER', body: 'Hola', hasAttachment: false, createdAt: at } })).toBe(
    'Clienta: Hola'
  );
  expect(lastMessageText({ last: { author: 'CUSTOMER', body: null, hasAttachment: true, createdAt: at } })).toBe(
    'Clienta: Adjunto'
  );
  expect(lastMessageText({ last: null })).toBe('Sin mensajes');
});

it('adjunto — el enlace pasa por el proxy del panel', () => {
  expect(attachmentUrl('c1', { id: 'a1', contentType: 'image/jpeg', sizeBytes: 10 })).toBe(
    '/api/conversations/c1/attachments/a1'
  );
});

it('pollCursor — pide desde lo que devolvió un sondeo, o desde el primer saliente que sigue en camino', () => {
  const done = [message({ id: 'a', seq: 1 }), message({ id: 'b', seq: 2, direction: 'OUT', status: 'SENT' })];
  const moving = [
    ...done,
    message({ id: 'c', seq: 3, direction: 'OUT', status: 'PENDING' }),
    message({ id: 'd', seq: 4 }),
  ];

  expect(pollCursor(done, 2)).toBe(2);
  expect(pollCursor(moving, 4)).toBe(2);
  expect(pollCursor([], 0)).toBe(0);
});

it('SIM Agent reply with a lower seq — un mensaje agregado al enviar no mueve el cursor', () => {
  const added = message({ id: 'b', seq: 5, direction: 'OUT', author: 'STAFF', status: 'SENT' });

  expect(pollCursor([message({ id: 'a', seq: 1 }), added], 1)).toBe(1);
  expect(pollCursor([added, message({ id: 'p', seq: 6, direction: 'OUT', status: 'PENDING' })], 1)).toBe(1);
});

const page = (from: number, count: number): ChatMessage[] =>
  Array.from({ length: count }, (_, i) =>
    message({ id: `m${from + i}`, seq: from + i, author: 'AGENT', direction: 'OUT', status: 'SENT' })
  );

// Una API de mentira con `total` mensajes que corta cada página en 100, como la real.
function server(total: number) {
  const afters: number[] = [];
  const fetchPage = async (after: number) => {
    afters.push(after);
    const first = after + 1;
    return { messages: page(first, Math.max(0, Math.min(MESSAGES_PAGE_SIZE, total - after))) };
  };
  return { afters, fetchPage };
}

it('SIM Long chat — carga todo el chat en una sola vuelta, sigue de página en página y no anuncia lo viejo', async () => {
  const { afters, fetchPage } = server(250);

  const first = await pullMessages(EMPTY_FEED, fetchPage);

  expect(afters).toEqual([0, 100, 200]);
  expect(first.feed.messages).toHaveLength(250);
  expect([first.feed.loaded, first.feed.top, first.announce]).toEqual([true, 250, '']);
});

it('SIM Long chat — con el chat entero cargado, un sondeo pide solo lo posterior y anuncia solo eso', async () => {
  const first = await pullMessages(EMPTY_FEED, server(250).fetchPage);
  const later = server(252);

  const next = await pullMessages(first.feed, later.fetchPage);

  expect(later.afters).toEqual([250]);
  expect(next.feed.messages).toHaveLength(252);
  expect(next.announce).toBe('Agente: Hola. Agente: Hola');
});

it('SIM Page of exactly 100 — pide una página más y termina cuando llega vacía', async () => {
  const { afters, fetchPage } = server(100);

  const pulled = await pullMessages(EMPTY_FEED, fetchPage);

  expect(afters).toEqual([0, 100]);
  expect(pulled.feed.messages).toHaveLength(100);
});

it('SIM Agent reply with a lower seq — la respuesta con un seq menor que el del mensaje enviado se recoge', async () => {
  const sent = message({ id: 'mine', seq: 7, direction: 'OUT', author: 'STAFF', status: 'SENT' });
  const feed = { messages: [message({ id: 'a', seq: 1 }), sent], top: 1, loaded: true };
  const reply = message({
    id: 'reply',
    seq: 3,
    direction: 'OUT',
    author: 'AGENT',
    status: 'SENT',
    body: 'Llegó la 37',
  });
  const asked: number[] = [];

  const next = await pullMessages(feed, async (after) => {
    asked.push(after);
    return { messages: [reply] };
  });

  expect(asked).toEqual([1]);
  expect(next.feed.messages.map((m) => m.id)).toEqual(['a', 'reply', 'mine']);
  expect(next.announce).toBe('Agente: Llegó la 37');
});

it('un fallo a mitad de la carga no da el chat por cargado', async () => {
  let calls = 0;
  const fetchPage = async (after: number) => {
    calls += 1;
    if (calls === 2) throw new Error('sin red');
    return { messages: page(after + 1, MESSAGES_PAGE_SIZE) };
  };

  await expect(pullMessages(EMPTY_FEED, fetchPage)).rejects.toThrow('sin red');
  expect(EMPTY_FEED.loaded).toBe(false);
});

it('CB Board columns — el nombre completo y el corto de cada columna, en el orden de las pestañas', () => {
  expect(COLUMN_ORDER.map((column) => COLUMN_SHORT[column])).toEqual([
    'Esperan',
    'Con persona',
    'Apartados',
    'Agente',
    'Cerrados',
  ]);
  expect(COLUMN_ORDER.map((column) => COLUMN_TEXT[column])).toEqual([
    'Espera a una persona',
    'Persona atendiendo',
    'Apartado en espera de pago',
    'Agente atendiendo',
    'Cerrado',
  ]);
});

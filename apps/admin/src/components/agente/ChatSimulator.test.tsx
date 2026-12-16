import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CLOSE_QUESTION, FILE_ERROR, MESSAGES_PAGE_SIZE, type Chat, type ChatMessage } from '../../lib/chats';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { advance } from '../../test/clock';
import ChatSimulator from './ChatSimulator';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const CHAT = '3f8a1c52-9b7e-4d21-8c63-5a0e7d9b1f44';
const ATT = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';
const FIXED = 'Te atiende una persona del equipo en unos minutos';

// La forma de `GET agent/status` de la API.
const STATUS = {
  model: 'scripted',
  mode: 'autonomous',
  monthSpentUsd: 0,
  monthBudgetUsd: 10,
  alert: false,
  cut: false,
};

interface Server {
  chat: Chat | null;
  messages: ChatMessage[];
  seen: Set<string>;
  enabled: boolean;
}

const chatOf = (over: Partial<Chat> = {}): Chat => ({
  id: CHAT,
  channel: 'SIMULATOR',
  contactPhone: '+59171234567',
  contactName: 'Ana',
  state: 'AGENT',
  handoffReason: null,
  stateSince: '2026-12-15T10:00:00Z',
  lastInboundAt: null,
  ...over,
});

const msgOf = (server: Server, over: Partial<ChatMessage>): ChatMessage => {
  const seq = over.seq ?? server.messages.length + 1;
  const base = { id: `m${seq}`, seq, direction: 'OUT', author: 'SYSTEM', body: null, attachment: null } as const;
  return { ...base, status: 'SENT', failure: null, createdAt: '2026-12-15T10:00:00Z', sentAt: null, ...over };
};

const push = (server: Server, over: Partial<ChatMessage>): ChatMessage => {
  const message = msgOf(server, over);
  server.messages.push(message);
  return message;
};

function setState(server: Server, state: Chat['state'], handoffReason: string | null = null) {
  if (server.chat) server.chat = { ...server.chat, state, handoffReason };
}

// Lo que hace la API con un mensaje de la clienta: lo guarda y contesta según el estado del chat.
function inbound(server: Server, request: FakeRequest) {
  const form = request.body as Record<string, unknown>;
  const externalId = String(form.externalId);
  if (server.seen.has(externalId)) return { conversationId: CHAT, messageId: 'm1', duplicate: true };
  server.seen.add(externalId);
  server.chat ??= chatOf({ contactName: (form.name as string) ?? null });
  const attachment = form.file ? { id: ATT, contentType: 'image/jpeg', sizeBytes: 3 } : null;
  const own = push(server, { direction: 'IN', author: 'CUSTOMER', body: String(form.body) || null, attachment });
  if (attachment) setState(server, 'WAITING_PERSON', 'ATTACHMENT');
  if (attachment) push(server, { body: FIXED });
  else if (server.chat.state === 'AGENT') push(server, { author: 'AGENT', body: 'Hola, ¿en qué te ayudo?' });
  return { conversationId: CHAT, messageId: own.id, duplicate: false };
}

// Lo que hace `GET conversations/:id/messages`: `{ messages }` con `seq > after`, hasta 100 y en orden.
function messagesAfter(server: Server, request: FakeRequest) {
  const after = Number(request.query.get('after') ?? 0);
  const found = server.messages.filter((m) => m.seq > after).sort((a, b) => a.seq - b.seq);
  return { messages: found.slice(0, MESSAGES_PAGE_SIZE) };
}

function moveTo(server: Server, state: Chat['state']) {
  setState(server, state);
  return server.chat;
}

function staffWrites(server: Server, request: FakeRequest) {
  const { body } = request.body as { body: string };
  setState(server, 'PERSON');
  return push(server, { author: 'STAFF', body });
}

// La forma de `GET channel/agent-switch` de la API.
const switchOf = (server: Server) => ({ enabled: server.enabled, changedAt: '2026-12-15T09:00:00Z', changedBy: null });

function switchAgent(server: Server, request: FakeRequest) {
  server.enabled = (request.body as { enabled: boolean }).enabled;
  if (!server.enabled && server.chat?.state === 'AGENT') setState(server, 'WAITING_PERSON', 'AGENT_OFF');
  return { ...switchOf(server), handedOff: server.chat?.state === 'WAITING_PERSON' ? 1 : 0 };
}

// El `last` de la lista de chats: el último mensaje con su autor y su texto.
function lastOf(server: Server) {
  const top = server.messages.at(-1);
  return top && { author: top.author, body: top.body, hasAttachment: !!top.attachment, createdAt: top.createdAt };
}

function start(initial: Partial<Server> = {}, overrides: Record<string, unknown> = {}) {
  const server: Server = { chat: null, messages: [], seen: new Set(), enabled: true, ...initial };
  const calls = fakeApi({
    'GET channel/info': { adapter: 'simulator' },
    'GET agent/status': STATUS,
    'GET channel/agent-switch': () => switchOf(server),
    'PUT channel/agent-switch': (request: FakeRequest) => switchAgent(server, request),
    'GET conversations': () => ({
      items: server.chat ? [{ ...server.chat, last: lastOf(server) }] : [],
      total: 1,
      page: 1,
      pageSize: 20,
    }),
    [`GET conversations/${CHAT}/messages`]: (request: FakeRequest) => messagesAfter(server, request),
    'POST channel/simulator/inbound': (request: FakeRequest) => inbound(server, request),
    [`POST conversations/${CHAT}/staff-messages`]: (request: FakeRequest) => staffWrites(server, request),
    [`POST conversations/${CHAT}/return`]: () => moveTo(server, 'AGENT'),
    [`POST conversations/${CHAT}/close`]: () => moveTo(server, 'CLOSED'),
    ...overrides,
  });
  render(<ChatSimulator />);
  return { server, calls };
}

const typeIn = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const posts = (calls: FakeRequest[], path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);

async function openNew(phone = '71234567', name = 'Ana') {
  await screen.findByRole('heading', { name: 'Nuevo chat' });
  typeIn('WhatsApp de la clienta', phone);
  typeIn('Nombre (opcional)', name);
  click('Crear chat');
}

async function writeAsCustomer(text: string) {
  typeIn('Mensaje de la clienta', text);
  click('Enviar como clienta');
}

it('SIM Simulator off — dice que está apagado y no muestra formularios', async () => {
  fakeApi({ 'GET channel/info': { adapter: 'whatsapp' } });
  render(<ChatSimulator />);

  expect(await screen.findByText('El simulador está apagado en esta instalación')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('SIM Customer writes and the system answers — ve «Hola» de «Clienta» y la respuesta, y el foco sigue en el campo', async () => {
  const { calls } = start();
  await openNew();

  await writeAsCustomer('Hola');

  expect(await screen.findByText('Hola, ¿en qué te ayudo?')).toBeInTheDocument();
  const list = within(screen.getByRole('list', { name: 'Mensajes del chat' }));
  expect(list.getByText('Hola')).toBeInTheDocument();
  expect(list.getByText('Clienta')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('Mensaje de la clienta')).toHaveFocus());
  expect(screen.getByLabelText('Mensaje de la clienta')).toHaveValue('');
  const sent = posts(calls, 'channel/simulator/inbound')[0]?.body as Record<string, string>;
  expect([sent.phone, sent.name, sent.body]).toEqual(['+59171234567', 'Ana', 'Hola']);
});

it('SIM Repeat the last message — el segundo envío lleva el mismo externalId y el chat no suma mensajes', async () => {
  const { calls } = start();
  await openNew();
  await writeAsCustomer('Hola');
  await screen.findByText('Hola, ¿en qué te ayudo?');

  click('Reenviar el último');

  expect(await screen.findByText('Repetido: el chat no suma otro mensaje')).toBeInTheDocument();
  const [first, second] = posts(calls, 'channel/simulator/inbound').map(
    (c) => (c.body as { externalId: string }).externalId
  );
  expect(second).toBe(first);
  expect(screen.getAllByText('Hola')).toHaveLength(1);
  expect(screen.getAllByText('Hola, ¿en qué te ayudo?')).toHaveLength(1);
});

const photo = () => new File(['x'], 'comprobante.jpg', { type: 'image/jpeg' });

it('SIM Attach a receipt — «Ver adjunto», espera a una persona por el adjunto y llega la respuesta fija', async () => {
  start();
  await openNew();
  fireEvent.change(screen.getByLabelText('Adjuntar archivo'), { target: { files: [photo()] } });

  click('Enviar como clienta');

  const link = await screen.findByRole('link', { name: 'Ver adjunto' });
  expect(link).toHaveAttribute('href', `/api/conversations/${CHAT}/attachments/${ATT}`);
  expect(await screen.findByText('Espera a una persona: Mandó un adjunto')).toBeInTheDocument();
  expect(await screen.findByText(FIXED)).toBeInTheDocument();
});

it('SIM Write as a person — el mensaje sale de «Persona» y el chat pasa a «Persona atendiendo»', async () => {
  start({ chat: chatOf() });
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
  await screen.findByRole('heading', { name: 'Ana · +591 7123 4567' });

  typeIn('Mensaje de la persona', 'Hola Ana, te ayudo yo');
  click('Enviar como persona');

  expect(await screen.findByText('Hola Ana, te ayudo yo')).toBeInTheDocument();
  expect(screen.getByText('Persona')).toBeInTheDocument();
  expect((await screen.findAllByText(/Persona atendiendo/)).length).toBeGreaterThan(0);
  expect(screen.getByLabelText('Mensaje de la persona')).toHaveValue('');
});

it('SIM Return the chat — pasa a «Agente atendiendo» y el siguiente mensaje recibe respuesta', async () => {
  const { calls } = start({ chat: chatOf({ state: 'PERSON' }) });
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));

  click('Devolver al agente');

  await waitFor(() => expect(screen.getAllByText('Agente atendiendo').length).toBeGreaterThan(0));
  expect(screen.queryByRole('button', { name: 'Devolver al agente' })).not.toBeInTheDocument();
  await writeAsCustomer('Gracias');
  expect(await screen.findByText('Hola, ¿en qué te ayudo?')).toBeInTheDocument();
  expect(posts(calls, `conversations/${CHAT}/return`)).toHaveLength(1);
});

it('SIM Close the chat — pide confirmación y el estado pasa a «Cerrado»', async () => {
  const { calls } = start({ chat: chatOf() });
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
  click('Cerrar chat');

  const dialog = await screen.findByRole('dialog', { name: CLOSE_QUESTION });
  expect(posts(calls, `conversations/${CHAT}/close`)).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar chat' }));

  await waitFor(() => expect(screen.getAllByText('Cerrado').length).toBeGreaterThan(0));
  expect(screen.queryByRole('button', { name: 'Cerrar chat' })).not.toBeInTheDocument();
});

it('SIM Switch the agent off — el interruptor dice «Apagado» y el chat espera por «Agente apagado»', async () => {
  start({ chat: chatOf() });
  const toggle = await screen.findByRole('switch', { name: 'Agente automático' });
  await waitFor(() => expect(toggle).toBeEnabled());

  fireEvent.click(toggle);
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Apagar el agente' }));

  expect(await screen.findByText('Apagado')).toBeInTheDocument();
  expect(await screen.findByText(/Espera a una persona: Agente apagado/)).toBeInTheDocument();
});

it('SIM Invalid WhatsApp — error bajo el campo, aria-invalid y el texto conservado', async () => {
  const { calls } = start();

  await openNew('123');

  const field = screen.getByLabelText('WhatsApp de la clienta');
  expect(await screen.findByText('Escribe un WhatsApp de 8 dígitos que empiece con 6 o 7')).toBeInTheDocument();
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(field).toHaveValue('123');
  expect(screen.queryByLabelText('Mensaje de la clienta')).not.toBeInTheDocument();
  expect(calls.some((c) => c.path === 'channel/simulator/inbound')).toBe(false);
});

it('SIM File too large — error bajo el campo, no se envía nada y el texto sigue escrito', async () => {
  const { calls } = start();
  await openNew();
  typeIn('Mensaje de la clienta', 'Mi comprobante');
  const big = new File([new Uint8Array(6 * 1024 * 1024)], 'grande.pdf', { type: 'application/pdf' });
  const input = screen.getByLabelText('Adjuntar archivo');

  fireEvent.change(input, { target: { files: [big] } });
  click('Enviar como clienta');

  expect(await screen.findByText(FILE_ERROR)).toBeInTheDocument();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Mensaje de la clienta')).toHaveValue('Mi comprobante');
  expect(posts(calls, 'channel/simulator/inbound')).toHaveLength(0);
});

it('Mensaje de una persona fuera de las 24 horas — el error de la API va bajo el campo y el texto se conserva', async () => {
  const message = 'La clienta escribió hace más de 24 horas';
  start(
    { chat: chatOf() },
    {
      [`POST conversations/${CHAT}/staff-messages`]: {
        status: 409,
        body: { statusCode: 409, error: 'CHAT_WINDOW_CLOSED', message },
      },
    }
  );
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));

  typeIn('Mensaje de la persona', 'Hola de nuevo');
  click('Enviar como persona');

  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByLabelText('Mensaje de la persona')).toHaveValue('Hola de nuevo');
});

it('Estado vacío — dice cómo crear el primer chat', async () => {
  start();

  expect(await screen.findByText('Todavía no hay chats. Crea uno con “Nuevo chat”')).toBeInTheDocument();
});

it('Error de red — muestra el error con «Reintentar» y vuelve a pedir la lista', async () => {
  let failing = true;
  const list = () => (failing ? { status: 500, body: { message: 'No se pudo cargar' } } : { items: [chatOf()] });
  start({}, { 'GET conversations': list });
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar');

  failing = false;
  click('Reintentar');

  expect(await screen.findByRole('button', { name: /Ana/ })).toBeInTheDocument();
});

it('«Enviando…» — el botón queda desactivado mientras la API responde', async () => {
  start();
  await openNew();
  const real = fetch;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => (await gate, real(url, init)))
  );

  await writeAsCustomer('Hola');

  const button = await screen.findByRole('button', { name: 'Enviando…' });
  expect(button).toBeDisabled();
  release();
  expect(await screen.findByRole('button', { name: 'Enviar como clienta' })).toBeEnabled();
});

it('El texto de un mensaje se pinta como texto, nunca como HTML', async () => {
  const { server } = start({ chat: chatOf() });
  push(server, { direction: 'IN', author: 'CUSTOMER', body: '<img src=x onerror=alert(1)><b>negrita</b>' });
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));

  const bubble = await screen.findByText('<img src=x onerror=alert(1)><b>negrita</b>');

  expect(bubble.querySelector('img, b')).toBeNull();
});

it('Un saliente que no se sabe si salió lo dice y suma el aviso', async () => {
  const { server } = start({ chat: chatOf() });
  push(server, { author: 'AGENT', body: 'Tenemos la 37', status: 'UNKNOWN' });
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));

  expect(await screen.findByText('No se sabe si salió')).toBeInTheDocument();
  expect(screen.getByText('Revisa en WhatsApp antes de repetirlo')).toBeInTheDocument();
});

async function pollWith(server: Server, over: Partial<ChatMessage>) {
  push(server, over);
  await advance(2000);
}

it('Un sondeo con mensajes nuevos no borra lo escrito ni mueve el foco, y anuncia la respuesta', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const { server } = start({ chat: chatOf() });
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
  await screen.findByText('Este chat todavía no tiene mensajes');
  const field = screen.getByLabelText('Mensaje de la persona');
  fireEvent.change(field, { target: { value: 'Borrador a medias' } });
  field.focus();

  await pollWith(server, { author: 'AGENT', body: 'Llegó la talla 37' });

  expect(await screen.findByText('Llegó la talla 37')).toBeInTheDocument();
  expect(field).toHaveValue('Borrador a medias');
  expect(field).toHaveFocus();
  expect(screen.getByText('Agente: Llegó la talla 37', { selector: '[aria-live="polite"]' })).toBeInTheDocument();
});

it('La región viva no anuncia el mensaje que acaba de enviar quien mira', async () => {
  start();
  await openNew();

  await writeAsCustomer('Quiero ver zapatos');

  await screen.findByText('Hola, ¿en qué te ayudo?');
  const live = document.querySelector('[aria-live="polite"]');
  expect(live?.textContent ?? '').not.toContain('Quiero ver zapatos');
});

it('SIM Chat list — el último mensaje sale de `last`, con su autor, y el teléfono va agrupado', async () => {
  const { server } = start({ chat: chatOf() });
  push(server, { direction: 'IN', author: 'CUSTOMER', body: 'Quiero la 37' });

  const row = await screen.findByRole('button', { name: /Ana/ });

  expect(row).toHaveTextContent('Clienta: Quiero la 37');
  expect(row).toHaveTextContent('+591 7123 4567 · Agente atendiendo');
});

it('SIM Messages shape — los mensajes de `{ messages }` llegan al chat', async () => {
  const { server } = start({ chat: chatOf() });
  push(server, { author: 'AGENT', body: 'Tenemos la 38' });

  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));

  expect(await screen.findByText('Tenemos la 38')).toBeInTheDocument();
});

it('SIM Agent reply with a lower seq — la respuesta con un seq menor que el del mensaje enviado no se pierde', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const holder: { server?: Server } = {};
  const write = (request: FakeRequest) => {
    const current = holder.server;
    if (!current) throw new Error('sin servidor');
    setState(current, 'PERSON');
    return push(current, { author: 'STAFF', body: (request.body as { body: string }).body, seq: 5 });
  };
  const { server } = start({ chat: chatOf() }, { [`POST conversations/${CHAT}/staff-messages`]: write });
  holder.server = server;
  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));
  await screen.findByText('Este chat todavía no tiene mensajes');

  typeIn('Mensaje de la persona', 'Hola Ana');
  click('Enviar como persona');
  await screen.findByText('Hola Ana');
  await pollWith(server, { author: 'AGENT', body: 'Llegó la 37', seq: 3 });

  expect(await screen.findByText('Llegó la 37')).toBeInTheDocument();
});

it('SIM Long chat — carga las páginas de 100 hasta el final y la región viva no anuncia lo viejo', async () => {
  const { server, calls } = start({ chat: chatOf() });
  for (let n = 1; n <= 230; n += 1) push(server, { author: 'AGENT', body: `Mensaje ${n}` });

  fireEvent.click(await screen.findByRole('button', { name: /Ana/ }));

  expect(await screen.findByText('Mensaje 230')).toBeInTheDocument();
  const asked = calls.filter((c) => c.path === `conversations/${CHAT}/messages`).map((c) => c.query.get('after'));
  expect(asked.slice(0, 3)).toEqual(['0', '100', '200']);
  expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe('');
});

it('SA Status in the simulator — la pantalla muestra el estado del agente junto al interruptor', async () => {
  start({}, { 'GET agent/status': { ...STATUS, monthSpentUsd: 8.5, alert: true } });

  expect(await screen.findByText('Gasto del mes: US$ 8,50 de 10')).toBeInTheDocument();
  expect(screen.getByText('El gasto del mes pasó el 80 % del tope')).toBeInTheDocument();
  expect(await screen.findByRole('switch', { name: 'Agente automático' })).toBeInTheDocument();
});

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CaseCard } from '../../lib/cases';
import type { ChatMessage } from '../../lib/chats';
import { caseCard, heldCard, ORDER_A } from '../../test/cases-fixtures';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { advance } from '../../test/clock';
import CaseDetail from './CaseDetail';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const message = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm1',
  seq: 1,
  direction: 'IN',
  author: 'CUSTOMER',
  body: 'Hola, ya pagué',
  attachment: null,
  status: 'DONE',
  failure: null,
  createdAt: '2026-12-15T14:40:00Z',
  sentAt: null,
  ...over,
});

interface Setup {
  card?: CaseCard;
  messages?: ChatMessage[];
  routes?: Record<string, unknown>;
}

function open({ card = caseCard(), messages = [message()], routes = {} }: Setup = {}) {
  const callbacks = { onClose: vi.fn(), onChanged: vi.fn() };
  const calls = fakeApi({
    [`GET cases/${card.conversationId}`]: card,
    [`GET conversations/${card.conversationId}/messages`]: { messages },
    ...routes,
  });
  render(<CaseDetail id={card.conversationId} viewerId="me" canConfirm {...callbacks} />);
  return { calls, ...callbacks };
}

const posts = (calls: FakeRequest[], path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);
const fail = (status: number, error: string) => ({
  status,
  body: { statusCode: status, error, message: 'Error de la API' },
});

it('el detalle muestra al contacto, la columna, el motivo, quién lo tiene y los mensajes como texto', async () => {
  open({ messages: [message({ body: '<img src=x onerror=alert(1)>' })] });

  expect(await screen.findByRole('heading', { level: 1, name: 'Ana' })).toBeInTheDocument();
  expect(screen.getByText('Espera a una persona')).toBeInTheDocument();
  expect(screen.getByText('Pidió hablar con una persona')).toBeInTheDocument();
  const bubble = await screen.findByText('<img src=x onerror=alert(1)>');
  expect(bubble.querySelector('img')).toBeNull();
});

it('CB Reply reaches the simulator — la caja «Responder» envía a staff-messages y limpia el texto al recibir 201', async () => {
  const sent = message({
    id: 'm2',
    seq: 2,
    direction: 'OUT',
    author: 'STAFF',
    body: 'Hola Ana, ya vi tu comprobante',
    status: 'SENT',
  });
  const { calls } = open({ routes: { 'POST conversations/c1/staff-messages': { body: sent } } });
  const box = await screen.findByLabelText('Responder');

  fireEvent.change(box, { target: { value: 'Hola Ana, ya vi tu comprobante' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

  expect(await screen.findByText('Persona')).toBeInTheDocument();
  expect(posts(calls, 'conversations/c1/staff-messages')[0]?.body).toEqual({ body: 'Hola Ana, ya vi tu comprobante' });
  await waitFor(() => expect(box).toHaveValue(''));
});

it('CB Window closed — dice que se le escriba desde la app de WhatsApp y el texto sigue en la caja', async () => {
  open({ routes: { 'POST conversations/c1/staff-messages': fail(409, 'CHAT_WINDOW_CLOSED') } });
  const box = await screen.findByLabelText('Responder');

  fireEvent.change(box, { target: { value: 'Hola de nuevo' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

  const text = 'Pasaron más de 24 horas desde su último mensaje: escríbele desde la app de WhatsApp';
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(box).toHaveValue('Hola de nuevo');
});

it('un sondeo no borra lo escrito en la caja ni mueve el foco', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const { calls } = open();
  const box = await screen.findByLabelText('Responder');
  fireEvent.change(box, { target: { value: 'Borrador a medias' } });
  box.focus();
  const before = calls.length;

  await advance(3000);

  expect(calls.length).toBeGreaterThan(before);
  expect(box).toHaveValue('Borrador a medias');
  expect(box).toHaveFocus();
});

it('«Tomar» llama a la API del caso y avisa al tablero', async () => {
  const { calls, onChanged } = open({
    routes: { 'POST cases/c1/take': caseCard({ takenBy: { id: 'me', name: 'Yo' } }) },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Tomar' }));

  expect(await screen.findByText('Ahora lo atiendes tú')).toBeInTheDocument();
  expect(posts(calls, 'cases/c1/take')).toHaveLength(1);
  expect(onChanged).toHaveBeenCalled();
});

it('«Devolver al agente» pide confirmación y después llama a return', async () => {
  const { calls } = open({
    card: caseCard({ state: 'PERSON', column: 'PERSON', takenBy: { id: 'me', name: 'Yo' } }),
    routes: { 'POST conversations/c1/return': caseCard() },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Devolver al agente' }));

  const dialog = await screen.findByRole('dialog', { name: /Devolver el chat al agente/ });
  expect(posts(calls, 'conversations/c1/return')).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Devolver al agente' }));

  await waitFor(() => expect(posts(calls, 'conversations/c1/return')).toHaveLength(1));
});

it('«Cerrar chat» pide confirmación y después llama a close', async () => {
  const { calls } = open({ routes: { 'POST conversations/c1/close': caseCard() } });
  fireEvent.click(await screen.findByRole('button', { name: 'Cerrar chat' }));

  const dialog = await screen.findByRole('dialog', { name: /Cerrar el chat/ });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar chat' }));

  await waitFor(() => expect(posts(calls, 'conversations/c1/close')).toHaveLength(1));
});

it('un caso cerrado no ofrece la caja «Responder» ni «Cerrar chat»', async () => {
  open({ card: caseCard({ state: 'CLOSED', column: 'CLOSED', waitingSince: null }) });

  await screen.findByRole('heading', { level: 1, name: 'Ana' });

  expect(screen.queryByLabelText('Responder')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cerrar chat' })).not.toBeInTheDocument();
});

const held = () => heldCard({ conversationId: 'c1' });

it('CH Receipt on a reserved order — «Comprobante recibido» llama a collection-hold del pedido', async () => {
  const route = `POST orders/${ORDER_A}/collection-hold`;
  const { calls } = open({ card: held(), routes: { [route]: { id: ORDER_A } } });

  fireEvent.click(await screen.findByRole('button', { name: 'Comprobante recibido' }));

  expect(await screen.findByText('Comprobante recibido: la reserva se alargó')).toBeInTheDocument();
  expect(posts(calls, `orders/${ORDER_A}/collection-hold`)).toHaveLength(1);
});

it('«Confirmar pago» del detalle usa el pedido del caso y `expectedStatus`', async () => {
  const route = `POST orders/${ORDER_A}/confirm-payment`;
  const { calls } = open({ card: held(), routes: { [route]: { id: ORDER_A } } });
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar pago' }));
  const dialog = await screen.findByRole('dialog', { name: /Confirmar el pago de A-0012/ });

  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar pago' }));

  expect(await screen.findByText('Pago confirmado: A-0012')).toBeInTheDocument();
  expect(posts(calls, `orders/${ORDER_A}/confirm-payment`)[0]?.body).toEqual({ expectedStatus: 'RESERVED' });
});

const draftMessage = () =>
  message({ id: 'd1', seq: 2, direction: 'OUT', author: 'AGENT', body: 'Llega mañana', status: 'DRAFT' });

it('CA Approve — con un borrador pendiente ofrece «Aprobar y enviar» como acción principal y aprueba', async () => {
  const route = 'POST conversations/c1/drafts/d1/approve';
  const { calls } = open({
    card: caseCard({ draftId: 'd1', reason: 'DRAFT_PENDING' }),
    messages: [message(), draftMessage()],
    routes: { [route]: { body: { id: 'd1', status: 'SENT' } } },
  });

  const approve = await screen.findByRole('button', { name: 'Aprobar y enviar' });
  expect(approve).toHaveClass('bg-action');
  expect(screen.getByRole('button', { name: 'Enviar' })).not.toHaveClass('bg-action');
  fireEvent.click(approve);

  await waitFor(() => expect(posts(calls, 'conversations/c1/drafts/d1/approve')).toHaveLength(1));
  expect(await screen.findByText('Borrador enviado')).toBeInTheDocument();
});

it('CA Approve twice — «Otra persona ya revisó este borrador» y el aviso queda a la vista', async () => {
  const route = 'POST conversations/c1/drafts/d1/approve';
  open({
    card: caseCard({ draftId: 'd1' }),
    messages: [draftMessage()],
    routes: { [route]: fail(409, 'DRAFT_ALREADY_REVIEWED') },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Aprobar y enviar' }));

  expect(
    await screen.findByText('Otra persona ya revisó este borrador', { selector: 'p.font-semibold' })
  ).toBeInTheDocument();
});

it('un caso que ya no existe lo dice', async () => {
  open({ routes: { 'GET cases/c1': fail(404, 'CONVERSATION_NOT_FOUND') } });

  expect(await screen.findByText('Este caso ya no existe')).toBeInTheDocument();
});

it("UX Take someone else's case — el detalle anuncia quién lo tenía", async () => {
  open({
    card: caseCard({ takenBy: { id: 'ana', name: 'Ana' } }),
    routes: { 'POST cases/c1/take': caseCard({ takenBy: { id: 'me', name: 'Yo' } }) },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Tomar' }));

  expect(await screen.findByText('Ahora lo atiendes tú (lo tenía Ana)')).toBeInTheDocument();
});

it('UX Unclaimed case — «Tomar» es la acción principal y «Enviar» queda secundaria', async () => {
  open();

  expect(await screen.findByRole('button', { name: 'Tomar' })).toHaveClass('bg-action');
  expect(screen.getByRole('button', { name: 'Enviar' })).not.toHaveClass('bg-action');
});

it('UX Sheet — el botón que cierra la hoja dice «Volver a Casos», distinto de «Cerrar chat»', async () => {
  open();

  expect(await screen.findByRole('button', { name: 'Volver a Casos' })).toBeInTheDocument();
});

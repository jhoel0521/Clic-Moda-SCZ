import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CaseCard } from '../../lib/cases';
import {
  caseCard,
  caseList,
  heldCard,
  HEADER_ROUTES,
  minutesBefore,
  ORDER_A,
  ORDER_B,
  SERVER_NOW,
} from '../../test/cases-fixtures';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { advance } from '../../test/clock';
import CaseBoard from './CaseBoard';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

type Routes = Record<string, unknown>;

function start(items: CaseCard[], routes: Routes = {}) {
  const calls = fakeApi({ ...HEADER_ROUTES, 'GET cases': () => caseList(items), ...routes });
  render(<CaseBoard canConfirm viewerId="me" />);
  return calls;
}

const posts = (calls: FakeRequest[], path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);
const gets = (calls: FakeRequest[]) => calls.filter((c) => c.method === 'GET' && c.path === 'cases');

async function openConfirm(name = 'Confirmar pago de A-0012') {
  fireEvent.click(await screen.findByRole('button', { name }));
  return screen.findByRole('dialog', { name: /Confirmar el pago/ });
}

it('CB Board at 360 px — pestañas con su nombre corto y su número, «Esperan» por defecto y el nombre completo de la columna', async () => {
  start([caseCard(), heldCard(), heldCard({ conversationId: 'c3' })]);

  const tabs = await screen.findAllByRole('tab');

  expect(tabs.map((t) => t.textContent)).toEqual([
    'Esperan 1',
    'Con persona 0',
    'Apartados 2',
    'Agente 0',
    'Cerrados 0',
  ]);
  expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { level: 2, name: 'Espera a una persona' })).toBeInTheDocument();
  fireEvent.click(tabs[2]!);
  expect(tabs[2]).toHaveAttribute('aria-selected', 'true');
});

it('CB Handed-off card — motivo en palabras, «Sin tomar» y «Esperando hace 1 min»', async () => {
  start([caseCard()]);

  await screen.findByText('Pidió hablar con una persona');

  expect(screen.getByText('Sin tomar')).toBeInTheDocument();
  expect(screen.getByText('Esperando hace 1 min')).toBeInTheDocument();
  expect(screen.getByText('Clienta: Quiero hablar con alguien')).toBeInTheDocument();
});

it('CB Five minutes without taking — la tarjeta con 5 minutos sin tomar dice «Sin tomar hace 5 min»', async () => {
  start([caseCard({ waitingSince: minutesBefore(5) })]);

  expect(await screen.findByText('Sin tomar hace 5 min')).toBeInTheDocument();
});

it('CB Taken before 5 minutes — un caso tomado a los 4 minutos no se marca a los 5', async () => {
  start([caseCard({ waitingSince: minutesBefore(5), takenBy: { id: 'me', name: 'Ana' } })]);

  expect(await screen.findByText('Tomado por Ana')).toBeInTheDocument();
  expect(screen.queryByText(/Sin tomar hace/)).not.toBeInTheDocument();
});

it("CB Take someone else's case — «Tomar» llama a la API, desactiva el botón y anuncia quién lo tenía", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const other = caseCard({ takenBy: { id: 'u2', name: 'Ana' } });
  const calls = start([other], { 'POST cases/c1/take': other });
  const real = fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/take')) await gate;
      return real(url, init);
    })
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Tomar el caso de Ana' }));

  expect(await screen.findByRole('button', { name: 'Tomar el caso de Ana' })).toBeDisabled();
  release();
  expect(await screen.findByText('Ahora lo atiendes tú (lo tenía Ana)')).toBeInTheDocument();
  expect(posts(calls, 'cases/c1/take')).toHaveLength(1);
});

it('CB Board survives a failed refresh — las tarjetas siguen con «Sin conexión: datos de las 10:42» y el siguiente sondeo lo quita', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let failing = false;
  start([caseCard()], {
    'GET cases': () => (failing ? { status: 500, body: { message: 'Error interno' } } : caseList([caseCard()])),
  });
  await screen.findByText('Pidió hablar con una persona');

  failing = true;
  await advance(3000);

  expect(await screen.findByText('Sin conexión: datos de las 10:42')).toBeInTheDocument();
  expect(screen.getByText('Pidió hablar con una persona')).toBeInTheDocument();
  failing = false;
  await advance(3000);
  await waitFor(() => expect(screen.queryByText(/Sin conexión/)).not.toBeInTheDocument());
});

it('un sondeo no cierra el diálogo abierto ni mueve el foco', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const calls = start([heldCard()]);
  const dialog = await openConfirm();
  const volver = within(dialog).getByRole('button', { name: 'Volver' });
  volver.focus();
  const before = gets(calls).length;

  await advance(3000);

  expect(gets(calls).length).toBeGreaterThan(before);
  expect(screen.getByRole('dialog', { name: /Confirmar el pago/ })).toBeInTheDocument();
  expect(volver).toHaveFocus();
});

it('la región viva habla solo cuando cambia el número de casos sin tomar', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let items = [caseCard()];
  start([], { 'GET cases': () => caseList(items) });
  const live = await screen.findByText('1 caso sin tomar');

  items = [caseCard({ waitingSince: minutesBefore(2) })];
  await advance(3000);
  expect(live).toHaveTextContent('1 caso sin tomar');
  items = [caseCard(), caseCard({ conversationId: 'c9' })];
  await advance(3000);

  await waitFor(() => expect(live).toHaveTextContent('2 casos sin tomar'));
});

it('Two taps at 360 px — «Confirmar pago» abre el diálogo con el código, el total y «Datos de las 10:42»', async () => {
  start([heldCard()]);

  const dialog = await openConfirm();

  expect(within(dialog).getByRole('heading', { level: 1 })).toHaveTextContent(
    '¿Confirmar el pago de A-0012 por Bs 349,90?'
  );
  expect(within(dialog).getByText('Datos de las 10:42')).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Confirmar pago' })).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Volver' })).toBeInTheDocument();
});

it('Two taps at 360 px — aceptar manda `expectedStatus` con el id de la tarjeta, anuncia el pago y el foco vuelve a la tarjeta', async () => {
  const calls = start([heldCard()], {
    [`POST orders/${ORDER_A}/confirm-payment`]: { id: ORDER_A, status: 'CONFIRMING' },
  });
  const dialog = await openConfirm();

  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar pago' }));

  expect(await screen.findByText('Pago confirmado: A-0012')).toBeInTheDocument();
  const sent = posts(calls, `orders/${ORDER_A}/confirm-payment`);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toEqual({ expectedStatus: 'RESERVED' });
  await waitFor(() => expect(document.querySelector('[data-case="c2"]')).toHaveFocus());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

const conflict = (status: string) => ({
  status: 409,
  body: { statusCode: 409, error: 'ORDER_STATUS_CHANGED', message: 'x', details: { status } },
});

it('CB Expired between the poll and the tap — un 409 EXPIRED deja el diálogo abierto con su texto, sin reintentar, y al cerrarlo pide los casos', async () => {
  const calls = start([heldCard()], { [`POST orders/${ORDER_A}/confirm-payment`]: conflict('EXPIRED') });
  const dialog = await openConfirm();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar pago' }));

  const text =
    'A-0012 venció después de esa lectura. No se confirmó nada: ábrelo en Pedidos para registrar el pago tardío';
  expect(await within(dialog).findByText(text)).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Confirmar pago' })).toBeDisabled();
  const before = gets(calls).length;

  fireEvent.click(within(dialog).getByRole('button', { name: 'Volver' }));

  await waitFor(() => expect(gets(calls).length).toBeGreaterThan(before));
  expect(posts(calls, `orders/${ORDER_A}/confirm-payment`)).toHaveLength(1);
});

it('CB Cancelled between the poll and the tap — un 409 CANCELLED dice que no se confirmó nada', async () => {
  start([heldCard()], { [`POST orders/${ORDER_A}/confirm-payment`]: conflict('CANCELLED') });
  const dialog = await openConfirm();

  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar pago' }));

  expect(await within(dialog).findByText('A-0012 ya no está apartado. No se confirmó nada')).toBeInTheDocument();
});

it('un 409 con el pago ya confirmado y un 404 tienen su texto', async () => {
  const route = `POST orders/${ORDER_A}/confirm-payment`;
  let reply: unknown = conflict('PAID');
  start([heldCard()], { [route]: () => reply });
  const dialog = await openConfirm();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar pago' }));
  expect(await within(dialog).findByText('El pago de A-0012 ya estaba confirmado')).toBeInTheDocument();

  reply = { status: 404, body: { statusCode: 404, error: 'ORDER_NOT_FOUND', message: 'x' } };
  cleanup();
  start([heldCard()], { [route]: () => reply });
  const again = await openConfirm();
  fireEvent.click(within(again).getByRole('button', { name: 'Confirmar pago' }));
  expect(await within(again).findByText('A-0012 ya no existe. No se confirmó nada')).toBeInTheDocument();
});

it('CB Another order of the same customer — con dos tarjetas de la misma clienta, la llamada lleva solo el id de la tocada', async () => {
  const second = heldCard({ conversationId: 'c3' }, { id: ORDER_B, code: 'A-0013', totalCents: 12000 });
  const calls = start([heldCard(), second], { [`POST orders/${ORDER_A}/confirm-payment`]: conflict('EXPIRED') });
  const dialog = await openConfirm('Confirmar pago de A-0012');

  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar pago' }));

  await within(dialog).findByText(/venció después de esa lectura/);
  expect(calls.filter((c) => c.path.startsWith('orders/')).map((c) => c.path)).toEqual([
    `orders/${ORDER_A}/confirm-payment`,
  ]);
});

it('CB Retained sale — dice que la venta no se aplicó, enlaza a Pedidos y no ofrece «Confirmar pago»', async () => {
  const retained = caseCard({ reason: 'SALE_NOT_APPLIED', retainedSale: { id: ORDER_B, code: 'A-0013' } });
  start([retained]);

  expect(await screen.findByText('La venta de un pago no se aplicó')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Revisar en Pedidos' })).toHaveAttribute(
    'href',
    `/pedidos?pedido=${ORDER_B}`
  );
  expect(screen.queryByRole('button', { name: /Confirmar pago/ })).not.toBeInTheDocument();
});

it('Atención sin permiso de pedidos no ve «Confirmar pago»', async () => {
  fakeApi({ ...HEADER_ROUTES, 'GET cases': () => caseList([heldCard()]) });
  render(<CaseBoard canConfirm={false} viewerId="me" />);

  await screen.findByText('Apartado en espera de pago', { selector: 'h2' });

  expect(screen.queryByRole('button', { name: /Confirmar pago/ })).not.toBeInTheDocument();
});

it('la tarjeta apartada dice el pedido, el total y «Vence a las 18:30», con la hora de lectura', async () => {
  start([heldCard({}, { expiresAt: '2026-12-15T22:30:00Z' })]);

  expect(await screen.findByText('Vence a las 18:30')).toBeInTheDocument();
  expect(screen.getByText('A-0012')).toBeInTheDocument();
  expect(screen.getByText(/Bs 349,90/)).toBeInTheDocument();
  expect(screen.getByText('Datos de las 10:42')).toBeInTheDocument();
});

it('cargando, vacío con su texto y error con «Reintentar»', async () => {
  let failing = true;
  start([], { 'GET cases': () => (failing ? { status: 500, body: { message: 'No se pudo cargar' } } : caseList([])) });
  expect(screen.getAllByText('Cargando…').length).toBeGreaterThan(0);
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar');

  failing = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

  expect(await screen.findByText('No hay chats que esperen a una persona')).toBeInTheDocument();
});

it('el nombre de la clienta y los mensajes se pintan como texto, nunca como HTML', async () => {
  start([
    caseCard({
      contactName: '<b>Ana</b>',
      lastMessage: {
        author: 'CUSTOMER',
        body: '<img src=x onerror=alert(1)>',
        hasAttachment: false,
        createdAt: SERVER_NOW,
      },
    }),
  ]);

  const text = await screen.findByText('Clienta: <img src=x onerror=alert(1)>');

  expect(text.querySelector('img')).toBeNull();
  expect(screen.getByText('<b>Ana</b>', { selector: 'h3' }).querySelector('b')).toBeNull();
});

it('«Abrir» abre el detalle del caso con `?caso=` en la dirección', async () => {
  start([caseCard()], { 'GET cases/c1': caseCard(), 'GET conversations/c1/messages': { messages: [] } });

  fireEvent.click(await screen.findByRole('button', { name: 'Abrir el caso de Ana' }));

  expect(await screen.findByRole('dialog', { name: 'Detalle del caso' })).toBeInTheDocument();
  expect(window.location.search).toBe('?caso=c1');
  window.history.replaceState(null, '', '/');
});

it('UX Five minutes without taking — la pestaña «Esperan» lleva icono y texto oculto con los casos sin tomar', async () => {
  start([caseCard({ waitingSince: minutesBefore(6) })]);

  const tab = (await screen.findAllByRole('tab'))[0]!;

  expect(tab.querySelector('svg')).not.toBeNull();
  expect(tab).toHaveTextContent('1 sin tomar hace más de 5 minutos');
});

it('UX Board at 360 px — el interruptor del agente va después de las columnas en el teléfono (order-last)', async () => {
  start([caseCard()]);

  const switchRow = (await screen.findByRole('switch', { name: 'Agente automático' })).closest('.max-lg\\:order-last');

  expect(switchRow).not.toBeNull();
});

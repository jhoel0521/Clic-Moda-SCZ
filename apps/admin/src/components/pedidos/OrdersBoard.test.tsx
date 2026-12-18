import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Order } from '../../lib/orders';
import { readPlace, savePlace } from '../../lib/return-place';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { advance } from '../../test/clock';
import OrdersBoard from './OrdersBoard';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  window.history.replaceState(null, '', '/');
});

const sandalLine = {
  lineNo: 1,
  sku: 'S-37',
  units: 1,
  priceCents: 28000,
  productName: 'Sandalia Mia',
  slug: 'sandalia-mia',
  size: '37',
  color: 'beige',
  photo: null,
};

const contactOf = (over: Partial<Order['contact']> = {}): Order['contact'] => ({
  phone: '+59171234567',
  name: 'Ana',
  recipientName: null,
  recipientPhone: null,
  deliveryAddress: null,
  city: null,
  ...over,
});

// Los pasos de la entrega y la devolución, todavía sin dar.
const NO_STEPS = {
  preparedAt: null,
  sentAt: null,
  sentBy: null,
  deliveredAt: null,
  returnedAt: null,
  returnedBy: null,
  returnReason: null,
  returnedLines: [],
  pickupAt: null,
  note: null,
  tracking: null,
  returnNote: null,
  problem: null,
  restock: [],
} satisfies Partial<Order>;

const order = (over: Partial<Order> = {}): Order => ({
  id: 'o12',
  number: 12,
  code: 'A-0012',
  status: 'RESERVED',
  source: 'WEB',
  totalCents: 28000,
  deliveryMode: 'PICKUP',
  createdAt: '2026-12-10T10:00:00Z',
  expiresAt: new Date(Date.now() + 12 * 60_000).toISOString(),
  attentionReason: null,
  paymentClaimedAt: null,
  paidAt: null,
  deliveryStatus: 'PENDING',
  ...NO_STEPS,
  refunds: [],
  refundDue: null,
  contact: contactOf(),
  lines: [sandalLine],
  ...over,
});

const webHold = { pairs: 37, orders: 21, limit: 200 };
const list = (items: Order[], hold: typeof webHold | null = webHold, refundsDue: number | null = null) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 20,
  webHold: hold,
  refundsDue,
  serverNow: '2026-12-17T16:00:00Z',
});
const board = (canOperate = true, search = '') =>
  render(<OrdersBoard canOperate={canOperate} initialSearch={search} />);
const last = (calls: FakeRequest[]) => calls.filter((call) => call.path === 'orders').at(-1);

it('Pedidos: abrir la pantalla — entra en «Esperando pago» y muestra la fila del pedido', async () => {
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();

  expect(await screen.findByText('A-0012')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Esperando pago', selected: true })).toBeInTheDocument();
  for (const text of ['Sandalia Mia, talla 37, beige', 'Bs 280,00', 'Ana · +59171234567', 'Quedan 12 min'])
    expect(screen.getByText(text)).toBeInTheDocument();
  expect(last(calls)?.query.has('group')).toBe(false);
});

it('Pedidos: pestaña compartible — ?grupo=pagados marca «Pagados» y pide el grupo paid', async () => {
  const calls = fakeApi({ 'GET orders': list([]) });
  board(true, '?grupo=pagados');

  expect(await screen.findByRole('tab', { name: 'Pagados', selected: true })).toBeInTheDocument();
  expect(last(calls)?.query.get('group')).toBe('paid');
});

it('Pedidos: línea del volumen — Atención lee los pares apartados desde la web', async () => {
  fakeApi({ 'GET orders': list([order()]) });
  board();

  expect(
    await screen.findByText('Apartados sin pago desde la web: 37 de 200 pares, en 21 pedidos')
  ).toBeInTheDocument();
});

it('Pedidos: búsqueda — «sandalia» no manda group y marca «Todos»', async () => {
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();
  await screen.findByText('A-0012');

  fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' sandalia ' } });
  fireEvent.submit(screen.getByRole('search'));

  await waitFor(() => expect(last(calls)?.query.get('q')).toBe('sandalia'));
  expect(last(calls)?.query.has('group')).toBe(false);
  expect(screen.getByRole('tab', { name: 'Todos', selected: true })).toBeInTheDocument();
  expect(window.location.search).toBe('?q=sandalia');
});

it('Pedidos: búsqueda sin resultados — dice qué se puede buscar', async () => {
  fakeApi({ 'GET orders': list([]) });
  board(true, '?q=zapato');

  expect(
    await screen.findByText('No encontramos pedidos con «zapato». Busca por código, teléfono, nombre o producto')
  ).toBeInTheDocument();
});

it('Pedidos: vencido con el pago anotado — la fila lleva el aviso destacado', async () => {
  const expired = order({
    status: 'EXPIRED',
    expiresAt: null,
    paymentClaimedAt: '2026-12-10T10:30:00Z',
    attentionReason: 'EXPIRED_WITH_PAYMENT',
  });
  fakeApi({ 'GET orders': list([expired]) });
  board();

  expect(await screen.findByText(/Toca “Confirmar pago”/)).toBeInTheDocument();
  expect(screen.getByText('Venció el apartado')).toBeInTheDocument();
});

it('Pedidos: pedido web nuevo — a los 15 s aparece y se anuncia', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let items = [order()];
  fakeApi({ 'GET orders': () => list(items) });
  board();
  await screen.findByText('A-0012');

  items = [order({ id: 'o13', code: 'A-0013' }), ...items];
  await advance(15_000);

  expect(await screen.findByText('A-0013')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('1 pedido nuevo');
});

it('Pedidos: pestaña oculta — no pide la lista hasta que vuelve a verse, y entonces una vez', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();
  await screen.findByText('A-0012');
  const visibility = vi.spyOn(document, 'visibilityState', 'get');

  visibility.mockReturnValue('hidden');
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  await act(async () => undefined); // el sondeo se registra en un efecto
  await act(async () => vi.advanceTimersByTime(45_000));
  expect(calls).toHaveLength(1);

  visibility.mockReturnValue('visible');
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  await waitFor(() => expect(calls).toHaveLength(2));
});

it('Pedidos: Despacho — ve solo «Pagados» y no ve la línea del volumen', async () => {
  const calls = fakeApi({ 'GET orders': list([order({ status: 'PAID' })], null) });
  board(false);

  expect(await screen.findByText('A-0012')).toBeInTheDocument();
  expect(screen.getAllByRole('tab')).toHaveLength(1);
  expect(screen.getByRole('tab', { name: 'Pagados', selected: true })).toBeInTheDocument();
  expect(screen.queryByText(/Apartados sin pago/)).not.toBeInTheDocument();
  expect(last(calls)?.query.get('group')).toBe('paid');
});

it('Pedidos: error de la API — muestra el mensaje y «Reintentar» vuelve a pedir', async () => {
  let fail = true;
  fakeApi({ 'GET orders': () => (fail ? { status: 500, body: { message: 'Error del servidor' } } : list([order()])) });
  board();
  expect(await screen.findByRole('alert')).toHaveTextContent('Error del servidor');

  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

  expect(await screen.findByText('A-0012')).toBeInTheDocument();
});

it('AO Open from the list — la fila entera es un enlace a /pedidos/<id>, sin botones dentro', async () => {
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();

  const row = within(await screen.findByRole('list')).getByRole('link');

  expect(row).toHaveAttribute('href', '/pedidos/o12');
  expect(row).toHaveTextContent('A-0012');
  expect(within(row).queryByRole('button')).not.toBeInTheDocument();
  expect(window.location.search).toBe('');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(calls.every((call) => call.path === 'orders')).toBe(true);
});

it('AO Open from the list — una dirección con ?pedido= ya no abre nada: la lista lo ignora y lo quita', async () => {
  fakeApi({ 'GET orders': list([order()]) });
  board(true, '?pedido=o12');
  await screen.findByText('A-0012');

  fireEvent.click(screen.getByRole('tab', { name: 'Atención' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(window.location.search).toBe('?grupo=atencion');
});

it('Pedidos: pestañas con teclado — flechas, Inicio y Fin mueven y activan; solo la marcada entra con Tab', async () => {
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();
  const first = await screen.findByRole('tab', { name: 'Esperando pago', selected: true });
  expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([0, -1, -1, -1, -1]);

  fireEvent.keyDown(first, { key: 'ArrowRight' });
  const second = await screen.findByRole('tab', { name: 'Atención', selected: true });
  expect(second).toHaveFocus();
  expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([-1, 0, -1, -1, -1]);

  fireEvent.keyDown(second, { key: 'End' });
  expect(await screen.findByRole('tab', { name: 'Todos', selected: true })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Todos' }), { key: 'ArrowRight' });
  expect(await screen.findByRole('tab', { name: 'Esperando pago', selected: true })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Esperando pago' }), { key: 'ArrowLeft' });
  expect(await screen.findByRole('tab', { name: 'Todos', selected: true })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Todos' }), { key: 'Home' });
  expect(await screen.findByRole('tab', { name: 'Esperando pago', selected: true })).toHaveFocus();
  expect(calls.length).toBeGreaterThan(1);
});

it('Pedidos: pestañas con teclado — una tecla que no es de navegación no cambia la pestaña', async () => {
  fakeApi({ 'GET orders': list([order()]) });
  board();
  const first = await screen.findByRole('tab', { name: 'Esperando pago', selected: true });

  fireEvent.keyDown(first, { key: 'a' });

  expect(screen.getByRole('tab', { name: 'Esperando pago', selected: true })).toBeInTheDocument();
});

it('Pedidos: pago anotado con la venta sin aplicar — la fila lleva el aviso y el motivo', async () => {
  const held = order({ status: 'CONFIRMING', expiresAt: null, attentionReason: 'SALE_NOT_APPLIED' });
  fakeApi({ 'GET orders': list([held]) });
  board();

  expect(await screen.findByText(/Pago anotado, sin descontar del inventario\. No le des el par/)).toBeInTheDocument();
  expect(screen.getByText('La venta no se descontó del inventario')).toBeInTheDocument();
});

const paidOrder = (over: Partial<Order> = {}): Order =>
  order({ status: 'PAID', expiresAt: null, paidAt: '2026-12-15T13:00:00Z', ...over });
const filters = () => within(screen.getByRole('navigation', { name: 'Pasos de la entrega' }));
const deliveredOrder = () =>
  paidOrder({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z', deliveryMode: 'PICKUP' });

it('AO Dispatch lands on orders to prepare — Despacho ve «Pagados» con «Por entregar» marcado y pide delivery=open', async () => {
  const calls = fakeApi({ 'GET orders': list([paidOrder()], null) });
  board(false);

  expect(await screen.findByText('A-0012')).toBeInTheDocument();
  expect(last(calls)?.query.get('group')).toBe('paid');
  expect(last(calls)?.query.get('delivery')).toBe('open');
  expect(filters().getByRole('link', { name: 'Por entregar' })).toHaveAttribute('aria-current', 'page');
  expect(
    filters()
      .getAllByRole('link')
      .map((link) => link.textContent)
  ).toEqual(['Por entregar', 'Entregados y cerrados']);
});

it('AO Filter kept on reload — «Entregados y cerrados» queda en la dirección y vuelve a marcarse', async () => {
  const calls = fakeApi({ 'GET orders': list([]) });
  board(true, '?grupo=pagados');
  await screen.findByRole('link', { name: 'Por entregar' });

  fireEvent.click(filters().getByRole('link', { name: 'Entregados y cerrados' }));

  await waitFor(() => expect(last(calls)?.query.get('delivery')).toBe('closed'));
  expect(window.location.search).toBe('?grupo=pagados&entrega=entregados');
  cleanup();
  board(true, window.location.search);
  expect(await screen.findByRole('link', { name: 'Entregados y cerrados' })).toHaveAttribute('aria-current', 'page');
});

it('AO Old address — ?entrega=preparar y ?entrega=preparados abren «Por entregar»', async () => {
  for (const old of ['preparar', 'preparados']) {
    const calls = fakeApi({ 'GET orders': list([]) });
    board(true, `?grupo=pagados&entrega=${old}`);

    const link = await screen.findByRole('link', { name: 'Por entregar' });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(last(calls)?.query.get('delivery')).toBe('open');
    cleanup();
  }
});

it('AO Nothing to prepare — «No hay pedidos por entregar» y, en el otro filtro, «Todavía no hay entregas»', async () => {
  fakeApi({ 'GET orders': list([]) });
  board(true, '?grupo=pagados');
  expect(await screen.findByText('No hay pedidos por entregar')).toBeInTheDocument();

  fireEvent.click(filters().getByRole('link', { name: 'Entregados y cerrados' }));
  expect(await screen.findByText('Todavía no hay entregas')).toBeInTheDocument();
});

it('Pedidos: Despacho busca un pedido entregado — la API recibe q sin delivery y ningún filtro queda marcado', async () => {
  const calls = fakeApi({ 'GET orders': list([deliveredOrder()], null) });
  board(false);
  await screen.findByText('A-0012');

  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'A-0012' } });
  fireEvent.submit(screen.getByRole('search'));

  await waitFor(() => expect(last(calls)?.query.get('q')).toBe('A-0012'));
  expect(last(calls)?.query.has('delivery')).toBe(false);
  expect(await screen.findByText('Entregado el 15/12, 15:00')).toBeInTheDocument();
  for (const link of filters().getAllByRole('link')) expect(link).not.toHaveAttribute('aria-current');
});

it('AO Home delivery without address — la fila dice «Yango» y «Falta la dirección de entrega» con texto', async () => {
  const home = paidOrder({ deliveryMode: 'DELIVERY' });
  fakeApi({ 'GET orders': list([home], null) });
  board(false);

  expect(await screen.findByText('Yango')).toBeInTheDocument();
  expect(screen.getByText('Falta la dirección de entrega')).toBeInTheDocument();
  expect(screen.getByText(/^Pagado hace /)).toBeInTheDocument();
});

it('AO Each paid row shows how it is delivered — Yango con dirección la muestra y no lleva el aviso', async () => {
  const contact = contactOf({ deliveryAddress: 'Calle Sucre 123' });
  fakeApi({ 'GET orders': list([paidOrder({ deliveryMode: 'DELIVERY', contact })], null) });
  board(false);

  expect(await screen.findByText('Yango · Calle Sucre 123')).toBeInTheDocument();
  expect(screen.queryByText('Falta la dirección de entrega')).not.toBeInTheDocument();
});

it('AO Delivered row — dice «Entregado el 15/12, 15:00» y no nombra a Despacho ni a quien lo marcó', async () => {
  const done = { ...deliveredOrder(), sentBy: 'u1' };
  fakeApi({ 'GET orders': list([done], null) });
  board(false, '?entrega=entregados');

  expect(await screen.findByText('Entregado el 15/12, 15:00')).toBeInTheDocument();
  expect(screen.getByText('Recojo')).toBeInTheDocument();
  expect(screen.queryByText(/Despacho|\bu1\b/)).not.toBeInTheDocument();
});

it('AO Terminal and appointment — «Terminal · Cochabamba» y «Recojo · 19/12, 15:00»', async () => {
  const terminal = paidOrder({
    id: 'o20',
    code: 'A-0020',
    deliveryMode: 'TERMINAL',
    contact: contactOf({ city: 'Cochabamba' }),
  });
  const pickup = paidOrder({ id: 'o21', code: 'A-0021', pickupAt: '2026-12-19T19:00:00Z' });
  fakeApi({ 'GET orders': list([terminal, pickup], null) });
  board(false);

  expect(await screen.findByText('Terminal · Cochabamba')).toBeInTheDocument();
  expect(screen.getByText('Recojo · 19/12, 15:00')).toBeInTheDocument();
});

it('AO Each paid row shows how it is delivered — «En camino» y «Cerrado con devolución el 15/12, 15:00»', async () => {
  const onRoad = paidOrder({ id: 'o22', code: 'A-0022', deliveryMode: 'DELIVERY', deliveryStatus: 'SENT' });
  const closed = paidOrder({
    id: 'o23',
    code: 'A-0023',
    deliveryStatus: 'RETURNED',
    returnedAt: '2026-12-15T19:00:00Z',
  });
  fakeApi({ 'GET orders': list([onRoad, closed], null) });
  board(false);

  expect(await screen.findByText('En camino')).toBeInTheDocument();
  expect(screen.getByText('Cerrado con devolución el 15/12, 15:00')).toBeInTheDocument();
});

function stubListHeight(total: number) {
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(total);
  return vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
}

it('AO Back to a search — con los datos ya leídos vuelve a la altura guardada, sin la búsqueda en la llave', async () => {
  const scrollTo = stubListHeight(2000);
  savePlace('/pedidos', 'lista', 400);
  window.history.replaceState(null, '', '/pedidos?q=sandalia');
  fakeApi({ 'GET orders': list([order()]) });
  board(true, '?q=sandalia');
  expect(scrollTo).not.toHaveBeenCalled();

  await screen.findByText('A-0012');

  await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 400));
  expect(screen.getByRole('searchbox')).toHaveValue('sandalia');
});

it('AO Back to a search — una altura mayor que la lista no pasa de lo que mide', async () => {
  const scrollTo = stubListHeight(1000);
  savePlace('/pedidos', 'lista', 5000);
  window.history.replaceState(null, '', '/pedidos');
  fakeApi({ 'GET orders': list([order()]) });
  board();

  await screen.findByText('A-0012');

  await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 1000 - window.innerHeight));
});

it('AO Back to a search — al salir de la página guarda la altura de esa pestaña y filtro', async () => {
  stubListHeight(2000);
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 250 });
  window.history.replaceState(null, '', '/pedidos?grupo=pagados&q=ana');
  fakeApi({ 'GET orders': list([order()]) });
  board(true, '?grupo=pagados&q=ana');
  await screen.findByText('A-0012');

  act(() => void window.dispatchEvent(new Event('pagehide')));

  expect(readPlace('/pedidos?grupo=pagados', 'lista', 999)).toBe(250);
  expect(readPlace('/pedidos', 'lista', 999)).toBeNull();
});

it('AO Back to a search — sin altura guardada no se desplaza', async () => {
  const scrollTo = stubListHeight(2000);
  window.history.replaceState(null, '', '/pedidos');
  fakeApi({ 'GET orders': list([order()]) });
  board();

  await screen.findByText('A-0012');

  expect(scrollTo).not.toHaveBeenCalled();
});

it('Pedidos: fuera de «Pagados» — no hay filtros de paso y la consulta no manda delivery', async () => {
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();
  await screen.findByText('A-0012');

  expect(screen.queryByRole('navigation', { name: 'Pasos de la entrega' })).not.toBeInTheDocument();
  expect(last(calls)?.query.has('delivery')).toBe(false);
});

// ---------------------------------------------------------------------------------------------------------
// «Por devolver» (order-refunds)

const paid = (over: Partial<Order> = {}) =>
  order({ status: 'PAID', expiresAt: null, paidAt: '2026-12-10T11:00:00Z', ...over });
const due = (cents: number, since: string) => ({ refundDue: { cents, since } });

it('AO Two pending — la pestaña dice «Por devolver (2)» y cada fila su monto y desde cuándo', async () => {
  const items = [
    paid({ ...due(28000, '2026-12-14T15:00:00Z') }),
    paid({ id: 'o13', number: 13, code: 'A-0013', ...due(20000, '2026-12-17T13:00:00Z') }),
  ];
  const calls = fakeApi({ 'GET orders': list(items, webHold, 2) });
  board(true, '?grupo=devolver');

  expect(await screen.findByRole('tab', { name: 'Por devolver (2)', selected: true })).toBeInTheDocument();
  expect(screen.getByText('Por devolver Bs 280,00 · hace 3 días')).toBeInTheDocument();
  expect(screen.getByText('Por devolver Bs 200,00 · desde hoy')).toBeInTheDocument();
  expect(last(calls)?.query.get('group')).toBe('refund');
});

it('AO Two pending — la fila de días atrás va en aviso, con ícono; la de hoy no', async () => {
  const items = [
    paid({ ...due(28000, '2026-12-14T15:00:00Z') }),
    paid({ id: 'o13', ...due(20000, '2026-12-17T13:00:00Z') }),
  ];
  fakeApi({ 'GET orders': list(items, webHold, 2) });
  board(true, '?grupo=devolver');

  const old = (await screen.findByText('Por devolver Bs 280,00 · hace 3 días')).parentElement!;
  const today = screen.getByText('Por devolver Bs 200,00 · desde hoy').parentElement!;

  expect(old).toHaveClass('text-warning');
  expect(old.querySelector('svg')).not.toBeNull();
  expect(today).not.toHaveClass('text-warning');
});

it('AO Nothing pending — la pestaña dice «Por devolver» sin número y la lista «No hay dinero por devolver»', async () => {
  fakeApi({ 'GET orders': list([], webHold, 0) });
  board(true, '?grupo=devolver');

  expect(await screen.findByText('No hay dinero por devolver')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Por devolver', selected: true })).toBeInTheDocument();
});

it('AO Opened late at night — abierta a las 23:30 en La Paz se lee con la hora del servidor: «desde ayer»', async () => {
  const late = paid({ ...due(28000, '2026-12-17T03:30:00Z') });
  fakeApi({ 'GET orders': { ...list([late], webHold, 1), serverNow: '2026-12-17T14:00:00Z' } });
  board(true, '?grupo=devolver');

  expect(await screen.findByText('Por devolver Bs 280,00 · desde ayer')).toBeInTheDocument();
});

it('AO Phone clock is wrong — con el reloj del teléfono adelantado, manda la hora del servidor', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(new Date('2026-12-25T12:00:00Z').getTime());
  fakeApi({ 'GET orders': list([paid({ ...due(28000, '2026-12-17T13:00:00Z') })], webHold, 1) });
  board(true, '?grupo=devolver');

  expect(await screen.findByText('Por devolver Bs 280,00 · desde hoy')).toBeInTheDocument();
});

it('AO Open the screen — la pestaña «Por devolver» va entre «Atención» y «Pagados»', async () => {
  fakeApi({ 'GET orders': list([order()], webHold, 1) });
  board();

  await screen.findByText('A-0012');

  const names = screen.getAllByRole('tab').map((tab) => tab.textContent);
  expect(names).toEqual(['Esperando pago', 'Atención', 'Por devolver (1)', 'Pagados', 'Todos']);
});

it('AO Shareable tab — tocar «Por devolver» deja ?grupo=devolver en la dirección', async () => {
  fakeApi({ 'GET orders': list([order()]) });
  board();

  fireEvent.click(await screen.findByRole('tab', { name: 'Por devolver' }));

  await waitFor(() => expect(window.location.search).toContain('grupo=devolver'));
});

it('una API sin `refundsDue` ni `serverNow` no rompe la lista: la pestaña va sin número', async () => {
  const old = { items: [order()], total: 1, page: 1, pageSize: 20, webHold };
  fakeApi({ 'GET orders': old });
  board();

  expect(await screen.findByRole('tab', { name: 'Por devolver' })).toBeInTheDocument();
});

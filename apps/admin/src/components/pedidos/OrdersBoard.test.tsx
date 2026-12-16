import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Order } from '../../lib/orders';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { advance } from '../../test/clock';
import OrdersBoard from './OrdersBoard';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
  preparedAt: null,
  deliveredAt: null,
  contact: { phone: '+59171234567', name: 'Ana', recipientName: null, deliveryAddress: null },
  lines: [sandalLine],
  ...over,
});

const webHold = { pairs: 37, orders: 21, limit: 200 };
const list = (items: Order[], hold: typeof webHold | null = webHold) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 20,
  webHold: hold,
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

it('Pedidos: abrir el detalle — tocar la fila deja el id en la URL y abre el detalle del pedido', async () => {
  fakeApi({ 'GET orders': list([order()]), 'GET orders/o12': order() });
  board();

  fireEvent.click(within(await screen.findByRole('list')).getByRole('button'));

  expect(window.location.search).toBe('?pedido=o12');
  const sheet = await screen.findByRole('dialog', { name: 'Detalle del pedido' });
  expect(await within(sheet).findByRole('link', { name: /Abrir chat/ })).toBeInTheDocument();
});

it('Pedidos: pestañas con teclado — flechas, Inicio y Fin mueven y activan; solo la marcada entra con Tab', async () => {
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();
  const first = await screen.findByRole('tab', { name: 'Esperando pago', selected: true });
  expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([0, -1, -1, -1]);

  fireEvent.keyDown(first, { key: 'ArrowRight' });
  const second = await screen.findByRole('tab', { name: 'Atención', selected: true });
  expect(second).toHaveFocus();
  expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([-1, 0, -1, -1]);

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

it('Pedidos: Despacho abre la pantalla — «Pagados» con «Por preparar» marcado y pide delivery=pending', async () => {
  const calls = fakeApi({ 'GET orders': list([paidOrder()], null) });
  board(false);

  expect(await screen.findByText('A-0012')).toBeInTheDocument();
  expect(last(calls)?.query.get('group')).toBe('paid');
  expect(last(calls)?.query.get('delivery')).toBe('pending');
  expect(filters().getByRole('link', { name: 'Por preparar' })).toHaveAttribute('aria-current', 'page');
  expect(filters().getAllByRole('link')).toHaveLength(3);
});

it('Pedidos: filtro compartible — ?entrega=preparados marca «Preparados» y elegir otro cambia la dirección', async () => {
  const calls = fakeApi({ 'GET orders': list([]) });
  board(true, '?grupo=pagados&entrega=preparados');

  const link = await screen.findByRole('link', { name: 'Preparados' });
  expect(link).toHaveAttribute('aria-current', 'page');
  expect(last(calls)?.query.get('delivery')).toBe('prepared');
  fireEvent.click(filters().getByRole('link', { name: 'Entregados' }));

  await waitFor(() => expect(last(calls)?.query.get('delivery')).toBe('delivered'));
  expect(window.location.search).toBe('?grupo=pagados&entrega=entregados');
  expect(screen.getByRole('link', { name: 'Entregados' })).toHaveAttribute('aria-current', 'page');
});

it('Pedidos: sin nada que preparar — dice qué falta en cada filtro', async () => {
  fakeApi({ 'GET orders': list([]) });
  board(true, '?grupo=pagados');
  expect(await screen.findByText('No hay pedidos por preparar')).toBeInTheDocument();

  fireEvent.click(filters().getByRole('link', { name: 'Preparados' }));
  expect(await screen.findByText('No hay pedidos preparados')).toBeInTheDocument();

  fireEvent.click(filters().getByRole('link', { name: 'Entregados' }));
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

it('Pedidos: a domicilio sin dirección — la fila lo dice con texto', async () => {
  const home = paidOrder({ deliveryMode: 'DELIVERY' });
  fakeApi({ 'GET orders': list([home], null) });
  board(false);

  expect(await screen.findByText('A domicilio')).toBeInTheDocument();
  expect(screen.getByText('Falta la dirección de entrega')).toBeInTheDocument();
  expect(screen.getByText(/^Pagado hace /)).toBeInTheDocument();
});

it('Pedidos: fila de un pedido a domicilio con dirección — muestra la dirección y no el aviso', async () => {
  const contact = { phone: '+59171234567', name: 'Ana', recipientName: null, deliveryAddress: 'Calle Sucre 123' };
  fakeApi({ 'GET orders': list([paidOrder({ deliveryMode: 'DELIVERY', contact })], null) });
  board(false);

  expect(await screen.findByText('Calle Sucre 123')).toBeInTheDocument();
  expect(screen.queryByText('Falta la dirección de entrega')).not.toBeInTheDocument();
});

it('Pedidos: fila entregada — dice cuándo y no nombra a Despacho', async () => {
  fakeApi({ 'GET orders': list([deliveredOrder()], null) });
  board(false, '?entrega=entregados');

  expect(await screen.findByText('Entregado el 15/12, 15:00')).toBeInTheDocument();
  expect(screen.getByText('Recojo en el showroom')).toBeInTheDocument();
  expect(screen.queryByText(/Despacho/)).not.toBeInTheDocument();
});

it('Pedidos: fuera de «Pagados» — no hay filtros de paso y la consulta no manda delivery', async () => {
  const calls = fakeApi({ 'GET orders': list([order()]) });
  board();
  await screen.findByText('A-0012');

  expect(screen.queryByRole('navigation', { name: 'Pasos de la entrega' })).not.toBeInTheDocument();
  expect(last(calls)?.query.has('delivery')).toBe(false);
});

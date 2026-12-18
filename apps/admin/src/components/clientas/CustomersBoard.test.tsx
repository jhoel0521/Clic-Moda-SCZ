import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CustomerRow } from '../../lib/customers';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import { advance, flushEffects } from '../../test/clock';
import CustomersBoard from './CustomersBoard';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const JOSE: CustomerRow = {
  id: 'k1',
  name: 'José Pérez',
  phone: '+59171234567',
  ordersCount: 2,
  lastOrderAt: '2026-12-15T19:00:00Z',
  conversationId: 'c1',
};

const page = (items: CustomerRow[], total = items.length) => ({ items, page: 1, pageSize: 20, total });

const order = (id: string, code: string, createdAt: string, status = 'PAID') => ({
  id,
  code,
  status,
  totalCents: 34990,
  createdAt,
  number: 1,
});

// Una API de mentira con la búsqueda real: nombre sin tildes o dígitos del WhatsApp.
function search(request: FakeRequest) {
  const q = (request.query.get('q') ?? '').toLowerCase();
  const plain = 'jose perez';
  const hit = !q || plain.includes(q) || JOSE.phone.includes(q);
  return page(hit ? [JOSE] : []);
}

function start(routes: Record<string, unknown> = {}, initialSearch = '') {
  const calls = fakeApi({
    'GET customers': search,
    'GET orders': {
      items: [order('o1', 'A-0001', '2026-12-10T15:00:00Z'), order('o2', 'A-0012', '2026-12-15T19:00:00Z')],
      page: 1,
      pageSize: 20,
      total: 2,
      webHold: null,
    },
    ...routes,
  });
  render(<CustomersBoard initialSearch={initialSearch} />);
  return calls;
}

const type = (value: string) => fireEvent.change(screen.getByLabelText('Nombre o WhatsApp'), { target: { value } });

it('AC Open a customer — la lista trae nombre, WhatsApp agrupado, «2 pedidos» y el último pedido', async () => {
  start();

  const row = await screen.findByRole('button', { name: /José Pérez/ });

  expect(row).toHaveTextContent('+591 7123 4567');
  expect(row).toHaveTextContent('2 pedidos');
  expect(row).toHaveTextContent('Último pedido: 15/12, 15:00');
});

it('AC Open a customer — al abrirla ve sus pedidos del más nuevo al más viejo y «Ver chat» abre su caso', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: /José Pérez/ }));

  const sheet = await screen.findByRole('dialog', { name: 'Ficha de la clienta' });

  const rows = await within(sheet).findAllByRole('link', { name: /A-00/ });
  expect(rows.map((r) => r.textContent?.slice(0, 6))).toEqual(['A-0012', 'A-0001']);
  expect(rows[0]).toHaveTextContent('Pagado');
  expect(within(sheet).getByRole('link', { name: 'Ver chat' })).toHaveAttribute('href', '/casos?caso=c1');
});

it('AC Open a customer — pide los pedidos por los dígitos del WhatsApp', async () => {
  const calls = start();
  fireEvent.click(await screen.findByRole('button', { name: /José Pérez/ }));

  await screen.findByRole('dialog', { name: 'Ficha de la clienta' });

  await waitFor(() => expect(calls.some((c) => c.path === 'orders' && c.query.get('q') === '59171234567')).toBe(true));
});

it('una clienta sin chat no ofrece «Ver chat»', async () => {
  start({ 'GET customers': page([{ ...JOSE, conversationId: null }]) });
  fireEvent.click(await screen.findByRole('button', { name: /José Pérez/ }));

  await screen.findByRole('dialog', { name: 'Ficha de la clienta' });

  expect(screen.queryByRole('link', { name: 'Ver chat' })).not.toBeInTheDocument();
});

it('AC No results — dice «No hay clientas con ese nombre o WhatsApp»', async () => {
  start();
  await screen.findByRole('button', { name: /José Pérez/ });

  type('zzz');

  expect(await screen.findByText('No hay clientas con ese nombre o WhatsApp')).toBeInTheDocument();
});

it('AC Search by name — la búsqueda espera 300 ms tras escribir y manda el texto una sola vez', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const calls = start();
  await flushEffects();
  const before = calls.filter((c) => c.path === 'customers').length;

  type('jo');
  type('jose');
  await advance(299);
  expect(calls.filter((c) => c.path === 'customers')).toHaveLength(before);
  await advance(1);

  const sent = calls.filter((c) => c.path === 'customers');
  expect(sent).toHaveLength(before + 1);
  expect(sent.at(-1)?.query.get('q')).toBe('jose');
});

it('AC Search by WhatsApp digits — «71234567» encuentra a la clienta de +59171234567', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  start();
  await flushEffects();

  type('71234567');
  await advance(300);
  vi.useRealTimers();

  expect(await screen.findByRole('button', { name: /José Pérez/ })).toBeInTheDocument();
});

it('error de red — muestra el error con «Reintentar» y vuelve a pedir', async () => {
  let failing = true;
  start({ 'GET customers': () => (failing ? { status: 500, body: { message: 'No se pudo cargar' } } : page([JOSE])) });
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar');

  failing = false;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

  expect(await screen.findByRole('button', { name: /José Pérez/ })).toBeInTheDocument();
});

it('con más de 20 clientas hay páginas y «Siguiente» pide la 2', async () => {
  const calls = start({ 'GET customers': page([JOSE], 45) });
  await screen.findByText('Página 1 de 3');

  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));

  await waitFor(() => expect(calls.some((c) => c.path === 'customers' && c.query.get('page') === '2')).toBe(true));
});

it('el nombre se pinta como texto, nunca como HTML', async () => {
  start({ 'GET customers': page([{ ...JOSE, name: '<b>José</b>' }]) });

  const name = await screen.findByText('<b>José</b>');

  expect(name.querySelector('b')).toBeNull();
});

it('AO Open from the customer — los pedidos de la ficha son enlaces a /pedidos/<id>, no una ventana', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: /José Pérez/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Ficha de la clienta' });

  const link = await within(sheet).findByRole('link', { name: /A-0012/ });

  expect(link).toHaveAttribute('href', '/pedidos/o2');
  expect(within(link).queryByRole('button')).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Detalle del pedido' })).not.toBeInTheDocument();
});

it('AO Back to the customer — abrir la ficha deja ?ficha=<id> en la dirección y cerrarla lo quita', async () => {
  start();
  fireEvent.click(await screen.findByRole('button', { name: /José Pérez/ }));
  await screen.findByRole('dialog', { name: 'Ficha de la clienta' });
  expect(window.location.search).toBe('?ficha=k1');

  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

  await waitFor(() => expect(window.location.search).toBe(''));
});

it('AO Back to the customer — la búsqueda y la página quedan en la dirección', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  start({ 'GET customers': () => page([JOSE], 45) });
  await flushEffects();

  type('jose');
  await advance(300);
  expect(window.location.search).toBe('?q=jose');

  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  await flushEffects();
  expect(window.location.search).toBe('?q=jose&pagina=2');
});

it('AO Back to the customer — con ?q=&pagina=&ficha= pide esa página y abre esa ficha', async () => {
  const calls = start({ 'GET customers': () => page([JOSE], 45) }, '?q=jose&pagina=2&ficha=k1');

  expect(await screen.findByRole('dialog', { name: 'Ficha de la clienta' })).toBeInTheDocument();

  const first = calls.find((call) => call.path === 'customers');
  expect(first?.query.get('q')).toBe('jose');
  expect(first?.query.get('page')).toBe('2');
  expect(screen.getByLabelText('Nombre o WhatsApp')).toHaveValue('jose');
});

it('AO Back to the customer — el primer disparo de la búsqueda no vuelve a la página 1', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const calls = start({ 'GET customers': () => page([JOSE], 45) }, '?q=jose&pagina=2');
  await flushEffects();

  await advance(300);

  const sent = calls.filter((call) => call.path === 'customers');
  expect(sent.map((call) => call.query.get('page'))).toEqual(['2']);
  expect(window.location.search).toBe('?q=jose&pagina=2');
});

it('AO Customer no longer on that page — una ficha que no está en la página leída se quita, sin ficha y sin error', async () => {
  start({}, '?ficha=otra-clienta');

  expect(await screen.findByRole('button', { name: /José Pérez/ })).toBeInTheDocument();

  await waitFor(() => expect(window.location.search).toBe(''));
  expect(screen.queryByRole('dialog', { name: 'Ficha de la clienta' })).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('AO Back to the customer — escribir una búsqueda nueva vuelve a la página 1', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const calls = start({ 'GET customers': () => page([JOSE], 45) }, '?q=jose&pagina=2');
  await flushEffects();

  type('rosa');
  await advance(300);

  const last = calls.filter((call) => call.path === 'customers').at(-1);
  expect(last?.query.get('q')).toBe('rosa');
  expect(last?.query.get('page')).toBe('1');
});

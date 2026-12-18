import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DispatchItem } from '../../lib/dispatch';
import DispatchBoard from './DispatchBoard';
import { board, ID_A, ID_B, ID_C, item, SERVER_NOW, stubApi, type Route } from './dispatch-fixtures';
import { settle, tick } from './step-harness';
import { URL_DELAY_MS } from './useBoardView';
import { POLL_MS } from './useDispatch';

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/despacho');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const PICKUP = item({ id: ID_A, code: 'A-0012' });
const YANGO = item({ id: ID_B, code: 'A-0013', deliveryMode: 'DELIVERY' });
const TERMINAL = item({ id: ID_C, code: 'A-0014', deliveryMode: 'TERMINAL' });
const ALL = [PICKUP, YANGO, TERMINAL];

async function open(items: DispatchItem[], search = '', routes: Record<string, Route> = {}) {
  stubApi({ 'GET orders/dispatch': () => board(items), ...routes });
  render(<DispatchBoard initialSearch={search} />);
  await settle();
}

const column = (name: RegExp) => screen.getByRole('region', { name });
const check = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name }));
const search = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar pedidos' }), { target: { value } });

it('DB Two groups — «Yango» y «Terminal» dejan solo esos y la dirección guarda la elección', async () => {
  await open(ALL);
  const pages = window.history.length;

  check('Yango 1');
  check('Terminal 1');

  expect(screen.getByRole('heading', { level: 2, name: 'Por preparar 2' })).toBeInTheDocument();
  expect(screen.queryByText('A-0012')).not.toBeInTheDocument();
  expect(window.location.search).toBe('?filtro=yango%2Cterminal');
  expect(window.history.length).toBe(pages); // la dirección se reemplaza: «atrás» no recorre filtros
});

it('DB Swipe to the next column — tocar una pestaña la marca y la dirección guarda la columna', async () => {
  await open(ALL);

  fireEvent.click(screen.getByRole('button', { name: 'Listos 0' }));

  expect(screen.getByRole('button', { name: 'Listos 0' })).toHaveAttribute('aria-current', 'true');
  expect(window.location.search).toBe('?columna=listos');
});

it('DB The board filters and searches on the spot — buscar no pide nada a la API y ignora tildes', async () => {
  const line = { productName: 'Sandalia Mía', size: '37', color: 'beige', sku: 'S', units: 1 };
  const lines = [{ ...line, photo: null, location: null }];
  // El otro pedido lleva otro producto: la búsqueda tiene que dejarlo fuera.
  const boot = { ...line, productName: 'Bota Lola', sku: 'B', photo: null, location: null };
  await open([item({ id: ID_A, code: 'A-0012', lines }), { ...YANGO, lines: [boot] }]);
  const reads = vi.mocked(fetch).mock.calls.length;

  search('MIA');

  expect(screen.getByText('A-0012')).toBeInTheDocument();
  expect(screen.queryByText('A-0013')).not.toBeInTheDocument();
  expect(vi.mocked(fetch).mock.calls.length).toBe(reads);
});

it('DB The board filters and searches on the spot — la búsqueda llega a la dirección 300 ms después', async () => {
  await open(ALL);

  search('sandalia');
  expect(window.location.search).toBe('');
  await tick(URL_DELAY_MS);

  expect(window.location.search).toBe('?q=sandalia');
});

it('DB Nothing matches — dice «Ningún pedido por entregar coincide» y ofrece salidas', async () => {
  await open(ALL);

  search('zzz');

  expect(screen.getByText('Ningún pedido por entregar coincide')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Buscar en todos los pedidos' })).toHaveAttribute('href', '/pedidos?q=zzz');
  fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
  expect(screen.getByText('A-0012')).toBeInTheDocument();
});

it('DB Match in another column — la columna sin resultados dice en cuál están y ofrece ir a ella', async () => {
  const ready = item({ id: ID_B, code: 'A-0099', deliveryStatus: 'PREPARED', preparedAt: SERVER_NOW });
  await open([PICKUP, ready], '?columna=preparar&q=A-0099');

  const preparar = column(/^Por preparar/);

  expect(within(preparar).getByText('Hay resultados en Listos')).toBeInTheDocument();
  expect(within(preparar).getByRole('button', { name: 'Ir a Listos' })).toBeInTheDocument();
});

it('DB See only the troubled ones — la franja deja solo los pedidos con aviso', async () => {
  const troubled = (id: string, code: string) => item({ id, code, alert: 'NOT_CONFIRMED', deliveryStatus: 'SENT' });
  await open([PICKUP, troubled(ID_B, 'A-0013'), troubled(ID_C, 'A-0014')]);

  fireEvent.click(screen.getByRole('button', { name: /2 necesitan atención/ }));
  expect(screen.queryByText('A-0012')).not.toBeInTheDocument();
  expect(screen.getByText('A-0013')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Ver todos/ }));

  expect(screen.getByText('A-0012')).toBeInTheDocument();
});

it('DB Nothing wrong — sin avisos no hay franja', async () => {
  await open(ALL);

  expect(screen.queryByText(/necesit/)).not.toBeInTheDocument();
});

it('DB Without a connection nothing is lost — si la primera lectura falla, ofrece «Reintentar»', async () => {
  const state = { fail: true };
  stubApi({ 'GET orders/dispatch': () => (state.fail ? Promise.reject(new TypeError('x')) : board(ALL)) });
  render(<DispatchBoard initialSearch="" />);
  await settle();
  expect(screen.getByText('No se pudo leer el tablero. Revisa la conexión')).toBeInTheDocument();
  state.fail = false;

  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await settle();

  expect(screen.getByText('A-0012')).toBeInTheDocument();
});

it('DB Without a connection nothing is lost — con datos viejos dice «Sin conexión…»', async () => {
  const state = { fail: false };
  stubApi({ 'GET orders/dispatch': () => (state.fail ? Promise.reject(new TypeError('x')) : board(ALL)) });
  render(<DispatchBoard initialSearch="" />);
  await settle();
  state.fail = true;

  await tick(POLL_MS);

  expect(screen.getByText('Sin conexión. Datos de las 15:00')).toBeInTheDocument();
  expect(screen.getByText('A-0012')).toBeInTheDocument();
});

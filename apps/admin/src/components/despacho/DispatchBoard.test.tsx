import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DispatchBoard as Board, DispatchItem } from '../../lib/dispatch';
import DispatchBoard from './DispatchBoard';
import {
  board,
  ID_A,
  ID_B,
  ID_C,
  item,
  orderBody,
  SERVER_NOW,
  stepPath,
  STEP_TIME,
  stubApi,
  terminalItem,
  type Route,
} from './dispatch-fixtures';
import { posts, settle, tick } from './step-harness';

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', '/despacho');
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const A = item({ id: ID_A, code: 'A-0012' });
const B = item({ id: ID_B, code: 'A-0013' });
const READY = { deliveryMode: 'DELIVERY', deliveryStatus: 'PREPARED', preparedAt: STEP_TIME } as const;
const C = item({ id: ID_C, code: 'A-0014', ...READY });

async function open(items: DispatchItem[], routes: Record<string, Route> = {}, search = '', over: Partial<Board> = {}) {
  const calls = stubApi({ 'GET orders/dispatch': () => board(items, over), ...routes });
  render(<DispatchBoard initialSearch={search} />);
  await settle();
  return calls;
}

const column = (name: RegExp) => screen.getByRole('region', { name });
// El primer botón con ese nombre: la primera tarjeta que lo ofrece.
const tap = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]!);
const prepared = (target: DispatchItem): Record<string, Route> => ({
  [`POST ${stepPath(target.id, 'prepared')}`]: () => orderBody(target, 'PREPARED', { preparedAt: STEP_TIME }),
});

it('DB The board has three columns and one tap per step — tres columnas con su número', async () => {
  const sent = item({ id: 'x4', code: 'A-0015', deliveryMode: 'DELIVERY', deliveryStatus: 'SENT', sentAt: SERVER_NOW });
  await open([A, B, C, sent]);

  expect(screen.getByRole('heading', { level: 2, name: 'Por preparar 2' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Listos 1' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'En camino 1' })).toBeInTheDocument();
});

it('DB Prepare with one tap — una sola petición, A-0012 pasa a «Listos» y se lee «A-0012 listo»', async () => {
  const calls = await open([A, B], prepared(A));

  tap('Listo');
  await settle();

  expect(posts(calls, stepPath(ID_A, 'prepared'))).toHaveLength(1);
  expect(within(column(/^Listos/)).getByText('A-0012')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'Por preparar 1' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Listos 1' })).toBeInTheDocument();
  expect(screen.getByText('A-0012 listo')).toBeInTheDocument();
});

it('DB Double tap does not reach the next card — el foco pasa a la siguiente y 500 ms sin otro paso', async () => {
  const calls = await open([A, B], { ...prepared(A), ...prepared(B) });
  tap('Listo');
  await settle();

  expect(document.activeElement).toBe(screen.getByRole('link', { name: 'A-0013' }));
  const next = within(column(/^Por preparar/)).getByRole('button', { name: 'Listo' });
  expect(next).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(next);
  expect(posts(calls, stepPath(ID_B, 'prepared'))).toHaveLength(0);
  await tick(500);
  fireEvent.click(next);
  await settle();

  expect(posts(calls, stepPath(ID_B, 'prepared'))).toHaveLength(1);
});

it('DB Column finished — dice «Todo preparado», ofrece «Ver listos» y el foco va al título', async () => {
  await open([A, C], prepared(A));

  tap('Listo');
  await settle();

  expect(screen.getByText('Todo preparado')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ver listos' })).toHaveClass('lg:hidden');
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Por preparar 0' }));
});

it('DB Empty columns — sin listos ni en camino dicen «Nada listo por ahora» y «Nada en camino»', async () => {
  await open([A]);

  expect(within(column(/^Listos/)).getByText('Nada listo por ahora')).toBeInTheDocument();
  expect(within(column(/^En camino/)).getByText('Nada en camino')).toBeInTheDocument();
});

it('DB Empty columns — sin ningún pedido abierto dice «No hay pedidos por entregar»', async () => {
  await open([]);

  expect(screen.getAllByText('No hay pedidos por entregar')).toHaveLength(1);
});

it('DB More orders than the board shows — avisa y enlaza a «Por entregar»', async () => {
  await open([A], {}, '', { truncated: true });

  const text = 'Hay más de 300 pedidos sin entregar. Se ven los más recientes; los más antiguos están en Pedidos';
  expect(screen.getByText(text)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ver en Pedidos' })).toHaveAttribute(
    'href',
    '/pedidos?grupo=pagados&entrega=por-entregar'
  );
});

it('DB Terminal orders leave together — salen solo por el grupo al final de «Listos»', async () => {
  await open([terminalItem('t1', 'A-0003'), terminalItem('t2', 'A-0004')]);

  const listos = column(/^Listos/);
  expect(within(listos).getByRole('button', { name: 'Llevar los 2' })).toBeInTheDocument();
  expect(within(listos).queryByRole('button', { name: 'Entregado' })).not.toBeInTheDocument();
  expect(within(listos).queryByRole('button', { name: 'Salió' })).not.toBeInTheDocument();
});

it('DB Phone with the wrong clock — «Hoy 15:00» sale de la hora del servidor', async () => {
  vi.setSystemTime(new Date('2026-12-25T10:00:00Z'));

  await open([item({ pickupAt: SERVER_NOW })]);

  expect(screen.getByText('Hoy 15:00')).toBeInTheDocument();
});

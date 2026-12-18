import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DispatchItem } from '../../lib/dispatch';
import DispatchBoard from './DispatchBoard';
import {
  board,
  deferred,
  ID_A,
  ID_B,
  ID_C,
  item,
  orderBody,
  stepPath,
  STEP_TIME,
  stubApi,
  terminalItem,
  type Route,
} from './dispatch-fixtures';
import { posts, settle, tick } from './step-harness';
import { POLL_MS } from './useDispatch';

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
const C = item({ id: ID_C, code: 'A-0014' });

// El tablero con lo que `server.items` tenga en cada lectura.
async function open(items: DispatchItem[], routes: Record<string, Route> = {}) {
  const server = { items };
  const calls = stubApi({ 'GET orders/dispatch': () => board(server.items), ...routes });
  render(<DispatchBoard initialSearch="" />);
  await settle();
  return { server, calls };
}

const column = (name: RegExp) => screen.getByRole('region', { name });
const codesIn = (name: RegExp) =>
  within(column(name))
    .getAllByRole('link')
    .map((link) => link.textContent);
const heading = (name: string) => screen.getByRole('heading', { level: 2, name });
const step = (target: DispatchItem, route: string, status: 'PENDING' | 'PREPARED'): Record<string, Route> => ({
  [`POST ${stepPath(target.id, route)}`]: () => orderBody(target, status, { preparedAt: STEP_TIME }),
});

it('DB Tap and refresh together — subir el dedo y tocar «Listo» manda el paso de esa tarjeta', async () => {
  const { server, calls } = await open([A, B], step(A, 'prepared', 'PREPARED'));
  const button = screen.getAllByRole('button', { name: 'Listo' })[0]!;
  await tick(POLL_MS - 1000);
  fireEvent.pointerDown(button);
  server.items = [C, A, B];
  await tick(1000);

  fireEvent.pointerUp(button);
  fireEvent.click(button);
  await settle();

  expect(posts(calls, stepPath(ID_A, 'prepared'))).toHaveLength(1);
  expect(posts(calls, stepPath(ID_B, 'prepared'))).toHaveLength(0);
  expect(screen.queryByText('A-0014')).not.toBeInTheDocument();
});

it('DB Stay while preparing — con 5 pedidos, sigue en «Por preparar» con 4 y «Listos» suma 1', async () => {
  const more = [A, B, C, item({ id: 'd', code: 'A-0015' }), item({ id: 'e', code: 'A-0016' })];
  await open(more, step(A, 'prepared', 'PREPARED'));

  fireEvent.click(screen.getAllByRole('button', { name: 'Listo' })[0]!);
  await settle();

  expect(heading('Por preparar 4')).toBeInTheDocument();
  expect(heading('Listos 1')).toBeInTheDocument();
  // La pestaña del teléfono dice «Preparar» (la columna, «Por preparar»).
  expect(screen.getByRole('button', { name: 'Preparar 4' })).toHaveAttribute('aria-current', 'true');
  expect(screen.getByRole('button', { name: 'Listos 1' })).toBeInTheDocument();
});

it('DB The step of a card changes in place — «Salió» pasa a «Entregado» y el toque no envía', async () => {
  const ready = item({ id: ID_A, code: 'A-0012', deliveryMode: 'DELIVERY', deliveryStatus: 'PREPARED' });
  const { server, calls } = await open([ready], step(ready, 'delivered', 'PREPARED'));
  expect(screen.getByRole('button', { name: 'Salió' })).toBeInTheDocument();
  server.items = [{ ...ready, deliveryMode: 'PICKUP' }];

  await tick(POLL_MS);
  fireEvent.click(screen.getByRole('button', { name: 'Entregado' }));
  await settle();

  expect(posts(calls, stepPath(ID_A, 'delivered'))).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Entregado' })).toHaveAttribute('aria-disabled', 'true');
});

it('DB A step marked by mistake is undone — «Deshacer» la devuelve debajo de la que tenía encima', async () => {
  const routes = { ...step(B, 'prepared', 'PREPARED'), ...step(B, 'step-back', 'PENDING') };
  await open([A, B, C], routes);
  fireEvent.click(screen.getAllByRole('button', { name: 'Listo' })[1]!);
  await settle();
  expect(codesIn(/^Por preparar/)).toEqual(['A-0012', 'A-0014']);

  await tick(500); // con un solo mensaje, su botón no acepta toques los primeros 500 ms
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
  await settle();

  expect(codesIn(/^Por preparar/)).toEqual(['A-0012', 'A-0013', 'A-0014']);
});

// Tres pedidos de terminal listos con sus rutas de «salió» y de «deshacer».
const GROUP = [terminalItem('t1', 'A-0003'), terminalItem('t2', 'A-0004'), terminalItem('t3', 'A-0006')];
const sentAt = '2026-12-17T19:00:09.000Z';
function groupRoutes(): Record<string, Route> {
  const routes: Record<string, Route> = {};
  for (const one of GROUP) {
    routes[`POST ${stepPath(one.id, 'sent')}`] = () => orderBody(one, 'SENT', { preparedAt: one.preparedAt, sentAt });
    routes[`POST ${stepPath(one.id, 'step-back')}`] = () => orderBody(one, 'PREPARED', { preparedAt: one.preparedAt });
  }
  return routes;
}

it('DB Undo the whole group — los 3 vuelven a «Listos» y vuelven marcados', async () => {
  await open(GROUP, groupRoutes());
  fireEvent.click(screen.getByRole('button', { name: 'Llevar los 3' }));
  await settle();
  expect(screen.getByText('3 pedidos salieron')).toBeInTheDocument();

  await tick(500);
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
  await settle();

  // Las casillas del grupo (las de los filtros también son casillas).
  const boxes = screen.getAllByRole('checkbox', { name: /^Llevar / });
  expect(boxes).toHaveLength(3);
  boxes.forEach((box) => expect(box).toBeChecked());
  expect(screen.getByRole('button', { name: 'Llevar los 3' })).toBeInTheDocument();
});

it('DB Touched while it is being sent — una casilla tocada a mitad del envío no cambia nada', async () => {
  const first = deferred<unknown>();
  const routes = { ...groupRoutes(), [`POST ${stepPath('t1', 'sent')}`]: () => first.promise };
  const { calls } = await open(GROUP, routes);
  fireEvent.click(screen.getByRole('button', { name: 'Llevar los 3' }));
  await settle();

  fireEvent.click(screen.getByRole('checkbox', { name: 'Llevar A-0004' }));
  expect(screen.getByRole('checkbox', { name: 'Llevar A-0004' })).toBeChecked();
  first.resolve(orderBody(GROUP[0]!, 'SENT', { preparedAt: GROUP[0]!.preparedAt, sentAt }));
  await settle();

  for (const one of GROUP) expect(posts(calls, stepPath(one.id, 'sent'))).toHaveLength(1);
  expect(screen.getByText('3 pedidos salieron')).toBeInTheDocument();
});

it('DB The board opens on the first column with orders — sin columna en la dirección, «Listos»', async () => {
  await open([item({ deliveryStatus: 'PREPARED', deliveryMode: 'DELIVERY', preparedAt: STEP_TIME })]);

  expect(screen.getByRole('button', { name: 'Listos 1' })).toHaveAttribute('aria-current', 'true');
});

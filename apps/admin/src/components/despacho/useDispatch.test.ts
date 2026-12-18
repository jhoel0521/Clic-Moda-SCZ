import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DispatchBoard } from '../../lib/dispatch';
import { board, deferred, hang, ID_A, ID_B, item, stubApi } from './dispatch-fixtures';
import { RELEASE_DELAY_MS } from './touch-gate';
import { IDLE_SORT_MS, LOCK_MS, POLL_MS, READ_TIMEOUT_MS, useDispatch } from './useDispatch';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

const A = () => item({ id: ID_A, code: 'A-0012' });
const B = () => item({ id: ID_B, code: 'A-0013' });
const codes = (hook: { current: ReturnType<typeof useDispatch> }) => hook.current.state?.items.map((i) => i.code);

// El tablero con la lectura que `current.value` tenga en cada momento.
function open(first: DispatchBoard | 'fail') {
  const server = { value: first };
  stubApi({
    'GET orders/dispatch': () => {
      if (server.value === 'fail') return Promise.reject(new TypeError('Failed to fetch'));
      return server.value;
    },
  });
  return { server, hook: renderHook(() => useDispatch()).result };
}

it('DB Refresh during a tap — las tarjetas no se mueven hasta que el dedo se levanta', async () => {
  const { server, hook } = open(board([A()]));
  await settle();
  await tick(POLL_MS - 500);
  fireEvent.pointerDown(document.body);
  server.value = board([B(), A()]);

  await tick(500);
  expect(codes(hook)).toEqual(['A-0012']);
  fireEvent.pointerUp(document.body);
  await tick(RELEASE_DELAY_MS);

  expect(codes(hook)).toEqual(['A-0012', 'A-0013']);
});

it('DB Finger never lifted — la lectura se aplica a los 3 s aunque el dedo no suba', async () => {
  const { server, hook } = open(board([A()]));
  await settle();
  await tick(POLL_MS - 500);
  fireEvent.pointerDown(document.body);
  server.value = board([A(), B()]);

  // Los 3 s cuentan desde que bajó el dedo, no desde la lectura.
  await tick(2900);
  expect(codes(hook)).toEqual(['A-0012']);
  await tick(100);

  expect(codes(hook)).toEqual(['A-0012', 'A-0013']);
});

it('DB Order does not move while the person looks — una lectura nueva respeta el lugar de cada tarjeta', async () => {
  const { server, hook } = open(board([A(), B()]));
  await settle();
  server.value = board([B(), A()]);

  await tick(POLL_MS);

  expect(codes(hook)).toEqual(['A-0012', 'A-0013']);
});

it('DB Left open on the computer — tras 2 minutos sin tocar, las tarjetas se ordenan por urgencia', async () => {
  const { server, hook } = open(board([A(), B()]));
  await settle();
  server.value = board([B(), A()]);

  await tick(IDLE_SORT_MS - POLL_MS);
  expect(codes(hook)).toEqual(['A-0012', 'A-0013']);
  await tick(POLL_MS);

  expect(codes(hook)).toEqual(['A-0013', 'A-0012']);
});

it('DB Order does not move while the person looks — volver a la pestaña ordena por urgencia', async () => {
  const { server, hook } = open(board([A(), B()]));
  await settle();
  server.value = board([B(), A()]);

  fireEvent(document, new Event('visibilitychange'));
  await settle();

  expect(codes(hook)).toEqual(['A-0013', 'A-0012']);
});

it('DB The step of a card changes in place — una lectura que cambia tarjetas bloquea la columna 500 ms', async () => {
  const { server, hook } = open(board([A()]));
  await settle();
  expect(hook.current.isLocked('preparar')).toBe(false);
  server.value = board([A(), B()]);

  await tick(POLL_MS);
  expect(hook.current.isLocked('preparar')).toBe(true);
  await tick(LOCK_MS);

  expect(hook.current.isLocked('preparar')).toBe(false);
});

it('DB Without a connection nothing is lost — con datos viejos conserva las tarjetas y avisa', async () => {
  const { server, hook } = open(board([A()]));
  await settle();
  server.value = 'fail';

  await tick(POLL_MS);
  expect(hook.current.offline).toBe(true);
  expect(codes(hook)).toEqual(['A-0012']);
  server.value = board([A()]);
  await tick(POLL_MS);

  expect(hook.current.offline).toBe(false);
});

it('DB Without a connection nothing is lost — si la primera lectura falla, ofrece reintentar', async () => {
  const { server, hook } = open('fail');
  await settle();
  expect(hook.current.status).toBe('failed');
  server.value = board([A()]);

  await act(async () => void (await hook.current.reload()));

  expect(hook.current.status).toBe('ready');
});

it('DB Old reading — una lectura lenta que llega después de una más nueva no la pisa', async () => {
  const slow = deferred<DispatchBoard>();
  const fast = deferred<DispatchBoard>();
  const queue = [slow, fast];
  stubApi({ 'GET orders/dispatch': () => queue.shift()!.promise });
  const { result: hook } = renderHook(() => useDispatch());
  await settle();
  act(() => void hook.current.reload());

  fast.resolve(board([A(), B()]));
  await settle();
  slow.resolve(board([A()]));
  await settle();

  expect(codes(hook)).toEqual(['A-0012', 'A-0013']);
});

it('DB Reading that never answers — a los 10 s se corta y, sin datos, ofrece reintentar', async () => {
  stubApi({ 'GET orders/dispatch': hang });
  const { result: hook } = renderHook(() => useDispatch());
  await settle();
  expect(hook.current.status).toBe('loading');

  await tick(READ_TIMEOUT_MS);

  expect(hook.current.status).toBe('failed');
});

it('DB Order does not move while the person looks — ordenar bloquea lo que se movió', async () => {
  const { server, hook } = open(board([A(), B()]));
  await settle();
  server.value = board([B(), A()]);
  await tick(POLL_MS);
  expect(hook.current.isLocked('preparar')).toBe(false);

  act(() => hook.current.resort());
  expect(hook.current.isLocked('preparar')).toBe(true);
  await tick(LOCK_MS);

  expect(hook.current.isLocked('preparar')).toBe(false);
});

it('DB Order does not move while the person looks — ordenar sin que nada cambie de lugar no bloquea', async () => {
  const { hook } = open(board([A(), B()]));
  await settle();

  act(() => hook.current.resort());

  expect(hook.current.isLocked('preparar')).toBe(false);
});

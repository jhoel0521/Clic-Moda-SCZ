import { act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deferred, orderBody, stepPath, terminalItem, type Route } from './dispatch-fixtures';
import { lastSaid, posts, settle, start, statusOf, undoLast, type Hook } from './step-harness';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const T1 = terminalItem('t1', 'A-0003');
const T2 = terminalItem('t2', 'A-0004');
const T3 = terminalItem('t3', 'A-0006');
const GROUP = [T1, T2, T3];

// «Salió» responde con su hora, distinta para cada pedido: «Deshacer» debe mandar la de cada uno.
const sentAt = (id: string): string => `2026-12-17T19:00:0${id.slice(1)}.000Z`;
const sentRoute =
  (id: string): Route =>
  () =>
    orderBody(
      GROUP.find((one) => one.id === id)!,
      'SENT',
      { preparedAt: T1.preparedAt, sentAt: sentAt(id) }
    );
const sentRoutes = (): Record<string, Route> =>
  Object.fromEntries(GROUP.map((one) => [`POST ${stepPath(one.id, 'sent')}`, sentRoute(one.id)]));
const backRoute =
  (id: string): Route =>
  () =>
    orderBody(
      GROUP.find((one) => one.id === id)!,
      'PREPARED'
    );
const backRoutes = (): Record<string, Route> =>
  Object.fromEntries(GROUP.map((one) => [`POST ${stepPath(one.id, 'step-back')}`, backRoute(one.id)]));

const send = async (hook: Hook, batch = GROUP) => {
  act(() => hook.current.step.sendBatch(batch));
  await settle();
};

it('DB One stays — salen los 2 marcados, el tercero sigue en Listos y se lee «2 pedidos salieron»', async () => {
  const { say, calls, hook } = await start(GROUP, sentRoutes());

  await send(hook, [T1, T3]);

  expect(posts(calls, stepPath('t1', 'sent'))).toHaveLength(1);
  expect([statusOf(hook, 't1'), statusOf(hook, 't2'), statusOf(hook, 't3')]).toEqual(['SENT', 'PREPARED', 'SENT']);
  expect(lastSaid(say)[0]).toBe('2 pedidos salieron');
  expect(lastSaid(say)[1]).toMatchObject({ label: 'Deshacer' });
});

it('DB Terminal orders leave together — se envían uno tras otro, no todos a la vez', async () => {
  const first = deferred<unknown>();
  const routes = { ...sentRoutes(), [`POST ${stepPath('t1', 'sent')}`]: () => first.promise };
  const { calls, hook } = await start(GROUP, routes);

  await send(hook);
  expect(calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([stepPath('t1', 'sent')]);
  first.resolve(orderBody(T1, 'SENT', { preparedAt: T1.preparedAt, sentAt: sentAt('t1') }));
  await settle();

  expect(posts(calls, stepPath('t2', 'sent'))).toHaveLength(1);
});

it('DB One fails — el primero y el tercero salen, el segundo queda con «No se pudo guardar»', async () => {
  const routes = { ...sentRoutes(), [`POST ${stepPath('t2', 'sent')}`]: () => Promise.reject(new TypeError('x')) };
  const { say, hook } = await start(GROUP, routes);

  await send(hook);

  expect([statusOf(hook, 't1'), statusOf(hook, 't2'), statusOf(hook, 't3')]).toEqual(['SENT', 'PREPARED', 'SENT']);
  expect(hook.current.step.failed['t2']?.text).toMatch(/^No se pudo guardar/);
  expect(lastSaid(say)[0]).toBe('2 de 3 pedidos salieron');
});

it('DB Someone reported a problem meanwhile — salen los otros 2 y ese queda con su aviso', async () => {
  const problem = { status: 409, body: { error: 'DELIVERY_PROBLEM_OPEN', message: 'Problema abierto' } };
  const { say, hook } = await start(GROUP, { ...sentRoutes(), [`POST ${stepPath('t2', 'sent')}`]: () => problem });

  await send(hook);

  expect(hook.current.step.failed['t2']?.text).toBe('Tiene un problema abierto');
  expect(statusOf(hook, 't3')).toBe('SENT');
  expect(lastSaid(say)[0]).toBe('2 de 3 pedidos salieron');
});

it('DB Undo the whole group — los 3 vuelven a Listos, cada uno con la hora de su paso', async () => {
  const { say, calls, hook } = await start(GROUP, { ...sentRoutes(), ...backRoutes() });
  await send(hook);

  await undoLast(say);

  expect(posts(calls, stepPath('t2', 'step-back'))[0]?.body).toEqual({ from: 'SENT', at: sentAt('t2') });
  expect([statusOf(hook, 't1'), statusOf(hook, 't2'), statusOf(hook, 't3')]).toEqual(Array(3).fill('PREPARED'));
  expect(lastSaid(say)[0]).toBe('3 pedidos volvieron a Listos');
});

it('DB Partial undo — vuelven los otros 2 y se lee el código del que no volvió', async () => {
  const stays = { status: 409, body: { message: 'Ya fue entregado' } };
  const { say, hook } = await start(GROUP, {
    ...sentRoutes(),
    ...backRoutes(),
    [`POST ${stepPath('t2', 'step-back')}`]: () => stays,
  });
  await send(hook);

  await undoLast(say);

  expect(lastSaid(say)[0]).toBe('2 de 3 volvieron a Listos. A-0004 no volvió');
  expect(statusOf(hook, 't1')).toBe('PREPARED');
});

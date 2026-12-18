import { act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { board, deferred, hang, ID_A, item, orderBody, stepPath, stubApi, STEP_TIME } from './dispatch-fixtures';
import {
  lastSaid,
  posts,
  prepared,
  PREPARED_PATH,
  preparedBody,
  run,
  settle,
  start,
  statusOf,
  tick,
  undoLast,
} from './step-harness';
import { POLL_MS } from './useDispatch';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const STEP_BACK = `POST ${stepPath(ID_A, 'step-back')}`;

it('DB Prepare with one tap — una sola petición, la tarjeta pasa a Listos y se lee «A-0012 listo»', async () => {
  const { say, calls, hook } = await start([item()], prepared());

  await run(hook, item(), 'prepared');

  expect(posts(calls, stepPath(ID_A, 'prepared'))).toHaveLength(1);
  expect(statusOf(hook)).toBe('PREPARED');
  expect(lastSaid(say)[0]).toBe('A-0012 listo');
  expect(lastSaid(say)[1]).toMatchObject({ label: 'Deshacer' });
});

it('DB Prepare with one tap — la tarjeta no se adelanta: sigue igual hasta que la API responde', async () => {
  const answer = deferred<unknown>();
  const { hook } = await start([item()], { [PREPARED_PATH]: () => answer.promise });

  await run(hook, item(), 'prepared');
  expect(hook.current.step.flying.has(ID_A)).toBe(true);
  expect(statusOf(hook)).toBe('PENDING');
  answer.resolve(preparedBody());
  await settle();

  expect(hook.current.step.flying.size).toBe(0);
  expect(statusOf(hook)).toBe('PREPARED');
});

it('DB Double tap does not reach the next card — dos toques seguidos mandan una sola petición', async () => {
  const { calls, hook } = await start([item()], prepared());

  act(() => {
    hook.current.step.run(item(), 'prepared');
    hook.current.step.run(item(), 'prepared');
  });
  await settle();

  expect(posts(calls, stepPath(ID_A, 'prepared'))).toHaveLength(1);
});

it('DB Request that never answers — a los 10 s ofrece Reintentar y las lecturas siguen', async () => {
  const { calls, hook } = await start([item()], { [PREPARED_PATH]: () => hang() });
  await run(hook, item(), 'prepared');

  await tick(10_000);
  expect(hook.current.step.flying.size).toBe(0);
  expect(hook.current.step.failed[ID_A]?.kind).toBe('save');
  const reads = () => calls.filter((call) => call.method === 'GET').length;
  const before = reads();
  await tick(POLL_MS);

  expect(reads()).toBeGreaterThan(before);
});

it('DB Answer lost — repetir un paso que sí se guardó queda listo, sin mensaje de error', async () => {
  let attempts = 0;
  const reply = () => (++attempts === 1 ? Promise.reject(new TypeError('Failed to fetch')) : preparedBody());
  const { say, hook } = await start([item()], { [PREPARED_PATH]: reply });
  await run(hook, item(), 'prepared');
  expect(hook.current.step.failed[ID_A]?.text).toMatch(/^No se pudo guardar/);

  await run(hook, item(), 'prepared');

  expect(statusOf(hook)).toBe('PREPARED');
  expect(hook.current.step.failed[ID_A]).toBeUndefined();
  expect(lastSaid(say)[0]).toBe('A-0012 listo');
});

it('DB Without a connection nothing is lost — si una lectura muestra que avanzó, el aviso se quita', async () => {
  const { hook } = await start([item()], { [PREPARED_PATH]: () => Promise.reject(new TypeError('x')) });
  await run(hook, item(), 'prepared');
  expect(hook.current.step.failed[ID_A]).toBeDefined();
  const advanced = board([item({ deliveryStatus: 'PREPARED', preparedAt: STEP_TIME })]);
  stubApi({ 'GET orders/dispatch': () => advanced });

  await tick(POLL_MS);

  expect(hook.current.step.failed[ID_A]).toBeUndefined();
});

it('DB A step marked by mistake is undone — «Deshacer» manda from y la hora que devolvió la API', async () => {
  const { say, calls, hook } = await start([item()], {
    ...prepared(),
    [STEP_BACK]: () => orderBody(item(), 'PENDING'),
  });
  await run(hook, item(), 'prepared');

  await undoLast(say);

  expect(posts(calls, stepPath(ID_A, 'step-back'))[0]?.body).toEqual({ from: 'PREPARED', at: STEP_TIME });
  expect(statusOf(hook)).toBe('PENDING');
  expect(lastSaid(say)[0]).toBe('A-0012 volvió a Por preparar');
});

it('DB Someone moved it meanwhile — el pedido sigue donde está y dice «A-0012 ya está En camino»', async () => {
  const sent = item({ deliveryStatus: 'SENT', sentAt: STEP_TIME });
  const { say, hook } = await start([item()], prepared());
  await run(hook, item(), 'prepared');
  stubApi({
    [STEP_BACK]: () => ({ status: 409, body: { message: 'Otra persona lo movió' } }),
    'GET orders/dispatch': () => board([sent]),
  });

  await undoLast(say);

  expect(lastSaid(say)[0]).toBe('A-0012 ya está En camino');
  expect(lastSaid(say)[2]).toEqual({ tone: 'warning' });
});

it('DB Order that cannot advance from the card — un problema abierto deja el aviso en la tarjeta', async () => {
  const conflict = { status: 409, body: { error: 'DELIVERY_PROBLEM_OPEN', message: 'Hay un problema abierto' } };
  const { say, hook } = await start([item()], { [PREPARED_PATH]: () => conflict });

  await run(hook, item(), 'prepared');

  expect(hook.current.step.failed[ID_A]).toMatchObject({ kind: 'problem', text: 'Tiene un problema abierto' });
  expect(say).not.toHaveBeenCalled();
});

it('DB Pickup skips the road — «Entregado» saca la tarjeta, sube «Entregados hoy» y se deshace', async () => {
  const ready = item({ deliveryStatus: 'PREPARED', preparedAt: STEP_TIME });
  const delivered = { deliveredAt: STEP_TIME, preparedAt: STEP_TIME };
  const { say, hook } = await start([ready], {
    [`POST ${stepPath(ID_A, 'delivered')}`]: () => orderBody(ready, 'DELIVERED', delivered),
    [STEP_BACK]: () => orderBody(ready, 'PREPARED', { preparedAt: STEP_TIME }),
  });

  await run(hook, ready, 'delivered');
  expect(hook.current.dispatch.state?.items).toHaveLength(0);
  expect(hook.current.dispatch.state?.deliveredToday).toBe(1);
  await undoLast(say);

  expect(statusOf(hook)).toBe('PREPARED');
  expect(hook.current.dispatch.state?.deliveredToday).toBe(0);
});

it('DB Old reading — una lectura que empezó antes del paso guardado se descarta', async () => {
  const slow = deferred<unknown>();
  const { hook } = await start([item()], prepared());
  stubApi({ ...prepared(), 'GET orders/dispatch': () => slow.promise });
  await tick(POLL_MS);

  await run(hook, item(), 'prepared');
  slow.resolve({ serverNow: STEP_TIME, items: [item()], truncated: false, deliveredToday: 0 });
  await settle();

  expect(statusOf(hook)).toBe('PREPARED');
});

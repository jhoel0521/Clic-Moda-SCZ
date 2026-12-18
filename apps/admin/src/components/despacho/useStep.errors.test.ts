import { act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { board, hang, ID_A, item, stepPath } from './dispatch-fixtures';
import { lastSaid, PREPARED_PATH, run, settle, start, tick } from './step-harness';
import { READ_TIMEOUT_MS } from './useDispatch';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const noAddress = { status: 409, body: { error: 'DELIVERY_ADDRESS_MISSING', message: 'Falta la dirección' } };
const moved = { status: 409, body: { error: 'ORDER_TRANSITION_CONFLICT', message: 'Otro lo movió' } };

it('DB Order that cannot advance from the card — sin dirección dice «A-0012: falta la dirección»', async () => {
  const { say, hook } = await start([item()], { [PREPARED_PATH]: () => noAddress });

  await run(hook, item(), 'prepared');

  expect(lastSaid(say)[0]).toBe('A-0012: falta la dirección');
  expect(lastSaid(say)[2]).toMatchObject({ tone: 'warning' });
  expect(hook.current.step.flying.size).toBe(0);
});

it('DB Order that cannot advance from the card — en un lote esa fila queda con «Falta la dirección»', async () => {
  const T = item({ deliveryMode: 'TERMINAL', deliveryStatus: 'PREPARED' });
  const { hook } = await start([T], { [`POST ${stepPath(ID_A, 'sent')}`]: () => noAddress });

  act(() => hook.current.step.sendBatch([T]));
  await settle();

  expect(hook.current.step.failed[ID_A]?.text).toBe('Falta la dirección');
});

it('DB Request that never answers — una lectura colgada tras un 409 se corta a los 10 s', async () => {
  let reads = 0;
  const routes = {
    'GET orders/dispatch': () => (++reads === 1 ? board([item()]) : hang()),
    [PREPARED_PATH]: () => moved,
  };
  const { hook } = await start([item()], routes);

  act(() => hook.current.step.run(item(), 'prepared'));
  await settle();
  expect(hook.current.step.flying.has(ID_A)).toBe(true);
  await tick(READ_TIMEOUT_MS);

  expect(hook.current.step.flying.has(ID_A)).toBe(false);
});

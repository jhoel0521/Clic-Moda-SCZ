import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import type { DispatchItem } from '../../lib/dispatch';
import { board, ID_A, item, orderBody, stepPath, stubApi, STEP_TIME, type Route } from './dispatch-fixtures';
import type { Show } from './step-actions';
import { useDispatch } from './useDispatch';
import { useStep } from './useStep';

// Lo común de las pruebas de `useStep`: el tablero y los pasos juntos, con una API simulada y el reloj falso.

export const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
export const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

function useHarness(say: Show) {
  const dispatch = useDispatch();
  const step = useStep({ dispatch, say, leave: () => undefined });
  return { dispatch, step };
}

// Abre el tablero con `items`; `routes` suma o cambia rutas de la API simulada.
export async function start(items: DispatchItem[], routes: Record<string, Route> = {}) {
  const say = vi.fn();
  const calls = stubApi({ 'GET orders/dispatch': () => board(items), ...routes });
  const { result } = renderHook(() => useHarness(say));
  await settle();
  return { say, calls, hook: result };
}

export type Hook = Awaited<ReturnType<typeof start>>['hook'];

export async function run(hook: Hook, target: DispatchItem, route: 'prepared' | 'sent' | 'delivered') {
  act(() => hook.current.step.run(target, route));
  await settle();
}

export const statusOf = (hook: Hook, id = ID_A) =>
  hook.current.dispatch.state?.items.find((other) => other.id === id)?.deliveryStatus;

export const posts = <T extends { method: string; path: string }>(calls: T[], path: string): T[] =>
  calls.filter((call) => call.method === 'POST' && call.path === path);

type Said = [string, { label: string; onAction: () => void }?, { tone?: string }?];

// Lo último que se dijo con `say`: el texto, la acción («Deshacer») y las opciones.
export const lastSaid = (say: ReturnType<typeof vi.fn>): Said => say.mock.calls.at(-1) as Said;

// Toca el «Deshacer» del último mensaje.
export async function undoLast(say: ReturnType<typeof vi.fn>) {
  act(() => lastSaid(say)[1]?.onAction());
  await settle();
}

export const PREPARED_PATH = `POST ${stepPath(ID_A, 'prepared')}`;
export const preparedBody = () => orderBody(item(), 'PREPARED', { preparedAt: STEP_TIME });
export const prepared = (): Record<string, Route> => ({ [PREPARED_PATH]: preparedBody });

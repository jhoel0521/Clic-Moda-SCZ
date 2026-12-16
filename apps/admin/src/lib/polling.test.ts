import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePolling, watchVisibility } from './polling';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const setVisibility = (state: 'visible' | 'hidden') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
};

it('watchVisibility — repite cada intervalo mientras la pestaña se ve', () => {
  const tick = vi.fn();
  const stop = watchVisibility(tick, 1000);

  vi.advanceTimersByTime(3000);

  expect(tick).toHaveBeenCalledTimes(3);
  stop();
});

it('watchVisibility — se detiene con la pestaña oculta y pide una vez al volver a verse', () => {
  const tick = vi.fn();
  const stop = watchVisibility(tick, 1000);

  setVisibility('hidden');
  vi.advanceTimersByTime(5000);
  expect(tick).not.toHaveBeenCalled();
  setVisibility('visible');

  expect(tick).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1000);
  expect(tick).toHaveBeenCalledTimes(2);
  stop();
});

it('watchVisibility — al detenerlo no vuelve a pedir', () => {
  const tick = vi.fn();
  watchVisibility(tick, 1000)();

  vi.advanceTimersByTime(5000);

  expect(tick).not.toHaveBeenCalled();
});

it('usePolling — llama siempre a la última función recibida', () => {
  const first = vi.fn();
  const second = vi.fn();
  const hook = renderHook(({ callback }) => usePolling(callback, 1000), { initialProps: { callback: first } });

  hook.rerender({ callback: second });
  act(() => vi.advanceTimersByTime(1000));

  expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 1]);
});

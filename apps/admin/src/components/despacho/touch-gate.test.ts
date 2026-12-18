import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RELEASE_DELAY_MS, TouchGate } from './touch-gate';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function gate() {
  const touch = new TouchGate();
  const free = vi.fn();
  touch.onFree = free;
  return { touch, free };
}

it('DB Refresh during a tap — con el dedo abajo el toque está en curso y al subir se libera', () => {
  const { touch, free } = gate();

  touch.press();
  expect(touch.busy).toBe(true);
  touch.release();
  vi.advanceTimersByTime(RELEASE_DELAY_MS);

  expect(touch.busy).toBe(false);
  expect(free).toHaveBeenCalledTimes(1);
});

it('DB Tap and refresh together — al subir el dedo sigue ocupado hasta que entra el `click`', () => {
  const { touch, free } = gate();
  touch.press();

  touch.release();
  vi.advanceTimersByTime(RELEASE_DELAY_MS - 1);

  expect(touch.busy).toBe(true);
  expect(free).not.toHaveBeenCalled();
});

it('DB Tap and refresh together — un toque nuevo cancela la espera de liberación', () => {
  const { touch, free } = gate();
  touch.press();
  touch.release();

  touch.press();
  vi.advanceTimersByTime(RELEASE_DELAY_MS);

  expect(touch.busy).toBe(true);
  expect(free).not.toHaveBeenCalled();
});

it('DB Refresh during a tap — touchstart y pointerdown seguidos cuentan como un solo toque', () => {
  const { touch } = gate();

  touch.press();
  touch.press();
  touch.release();
  vi.advanceTimersByTime(RELEASE_DELAY_MS);

  expect(touch.busy).toBe(false);
});

it('DB Refresh during a tap — tras desplazarse espera 200 ms sin otro desplazamiento', () => {
  const { touch, free } = gate();

  touch.scrolled();
  vi.advanceTimersByTime(199);
  expect(touch.busy).toBe(true);
  vi.advanceTimersByTime(1);

  expect(touch.busy).toBe(false);
  expect(free).toHaveBeenCalledTimes(1);
});

it('DB Finger never lifted — a los 3 s el toque se da por terminado', () => {
  const { touch, free } = gate();

  touch.press();
  vi.advanceTimersByTime(2999);
  expect(touch.busy).toBe(true);
  vi.advanceTimersByTime(1);

  expect(touch.busy).toBe(false);
  expect(free).toHaveBeenCalledTimes(1);
});

it('DB Finger never lifted — salir de la pestaña termina el toque', () => {
  const { touch, free } = gate();
  touch.press();

  touch.leave();

  expect(touch.busy).toBe(false);
  expect(free).toHaveBeenCalledTimes(1);
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REFRESH_MS, startOrderLive, type LiveEnv } from './order-live';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// Un navegador falso: cada lectura de la página devuelve el siguiente estado de `pages`.
function fakeEnv(first: string, pages: string[]) {
  const state = { visible: true, shown: first, onVisible: () => {} };
  const load = vi.fn(() => Promise.resolve(pages.shift() ?? first));
  const env: LiveEnv = {
    visible: () => state.visible,
    currentStatus: () => state.shown,
    load,
    swap: (html) => (state.shown = html),
    onVisible: (callback) => (state.onVisible = callback),
  };
  return { env, state, load };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function followingCases(): void {
  it('SK Reserving becomes reserved: a los 10 s lee la página y muestra el estado nuevo', async () => {
    const { env, state, load } = fakeEnv('RESERVING', ['RESERVED']);
    startOrderLive(env);
    await tick(REFRESH_MS - 1);
    expect(load).not.toHaveBeenCalled();
    await tick(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(state.shown).toBe('RESERVED');
  });

  it('con CONFIRMING sigue pidiendo cada 10 s', async () => {
    const { env, load } = fakeEnv('CONFIRMING', ['CONFIRMING', 'CONFIRMING', 'CONFIRMING']);
    startOrderLive(env);
    await tick(REFRESH_MS * 3);
    expect(load).toHaveBeenCalledTimes(3);
  });
}

function stoppingCases(): void {
  it('SK Refresh stops on a final state: con PAID deja de pedir', async () => {
    const { env, load } = fakeEnv('RESERVED', ['PAID']);
    startOrderLive(env);
    await tick(REFRESH_MS * 5);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('un pedido que ya empezó en un estado final no pide nada', async () => {
    const { env, load } = fakeEnv('EXPIRED', []);
    startOrderLive(env);
    await tick(REFRESH_MS * 3);
    expect(load).not.toHaveBeenCalled();
  });

  it('un error de lectura no detiene el refresco', async () => {
    const { env, load } = fakeEnv('RESERVING', []);
    load.mockRejectedValueOnce(new Error('sin red'));
    startOrderLive(env);
    await tick(REFRESH_MS * 2);
    expect(load).toHaveBeenCalledTimes(2);
  });
}

function hiddenCases(): void {
  it('con la pestaña oculta no pide; al volver a verse pide una vez y retoma', async () => {
    const { env, state, load } = fakeEnv('RESERVED', []);
    startOrderLive(env);
    state.visible = false;
    await tick(REFRESH_MS * 3);
    expect(load).not.toHaveBeenCalled();
    state.visible = true;
    state.onVisible();
    await tick(0);
    expect(load).toHaveBeenCalledTimes(1);
    await tick(REFRESH_MS);
    expect(load).toHaveBeenCalledTimes(2);
  });
}

describe('order-live: sigue', followingCases);
describe('order-live: se detiene', stoppingCases);
describe('order-live: pestaña oculta', hiddenCases);

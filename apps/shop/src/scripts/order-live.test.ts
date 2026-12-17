import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LIVE_NOTE,
  OFFLINE_NOTE,
  REFRESH_MS,
  SLOW_REFRESH_MS,
  startOrderLive,
  type LiveEnv,
} from './order-live';
import type { ConnectionHandlers, LiveConnection } from './live-connection';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const FINAL = ['DELIVERED', 'CANCELLED', 'REJECTED'];
type Page = string | null | Error;
const noop = (): void => undefined;

type State = ReturnType<typeof fakeState>;

const fakeState = (first: string) => ({
  visible: true,
  shown: first,
  note: 'inicial',
  onVisibility: noop as (visible: boolean) => void,
  handlers: null as ConnectionHandlers | null,
});

function makeEnv(state: State, load: LiveEnv['load'], connection: LiveConnection): LiveEnv {
  return {
    visible: () => state.visible,
    isFinal: () => FINAL.includes(state.shown),
    load,
    swap: (html) => {
      state.shown = html;
      return FINAL.includes(html);
    },
    note: (text) => (state.note = text),
    onVisibility: (callback) => (state.onVisibility = callback),
    connect: (handlers) => {
      state.handlers = handlers;
      return connection;
    },
  };
}

// Un navegador falso: cada lectura de la página devuelve la siguiente de `pages` (null = 404).
function fakeEnv(first: string, pages: Page[] = []) {
  const state = fakeState(first);
  const connection = { start: vi.fn(), stop: vi.fn() };
  const load = vi.fn((): Promise<string | null> => {
    const next = pages.shift();
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(next === undefined ? state.shown : next);
  });
  const env = makeEnv(state, load, connection);
  return { env, state, load, connection };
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

  it('SK Late payment revives the order: un EXPIRED sigue leyendo y pasa solo a PAID', async () => {
    const { env, state, load } = fakeEnv('EXPIRED', ['EXPIRED', 'PAID']);
    startOrderLive(env);
    await tick(REFRESH_MS * 2);
    expect(state.shown).toBe('PAID');
    await tick(REFRESH_MS);
    expect(load).toHaveBeenCalledTimes(3);
  });
}

function expiredCases(): void {
  it('SK Late payment without pairs: vuelve solo a EXPIRED y sigue leyendo', async () => {
    const { env, state, load } = fakeEnv('PAID', ['EXPIRED', 'EXPIRED']);
    startOrderLive(env);
    await tick(REFRESH_MS * 3);
    expect(state.shown).toBe('EXPIRED');
    expect(load).toHaveBeenCalledTimes(3);
  });
}

function slowPaceCases(): void {
  it('SK Hold extended by the team: con la conexión lista lee cada 60 s', async () => {
    const { env, state, load } = fakeEnv('RESERVED', ['RESERVED', 'RESERVED_NEW']);
    startOrderLive(env);
    state.handlers?.pace(true);
    state.handlers?.ready();
    await tick(0);
    expect(load).toHaveBeenCalledTimes(1);
    await tick(SLOW_REFRESH_MS - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(state.shown).toBe('RESERVED_NEW');
  });

  it('sin conexión lista vuelve a leer cada 10 s', async () => {
    const { env, state, load } = fakeEnv('RESERVED');
    startOrderLive(env);
    state.handlers?.pace(true);
    state.handlers?.pace(false);
    await tick(REFRESH_MS * 2);
    expect(load).toHaveBeenCalledTimes(2);
  });
}

function stoppingCases(): void {
  it('SK Refresh stops on a final state: con DELIVERED deja de leer, cierra la conexión y quita el texto', async () => {
    const { env, state, load, connection } = fakeEnv('RESERVED', ['DELIVERED']);
    startOrderLive(env);
    await tick(REFRESH_MS * 5);
    expect(load).toHaveBeenCalledTimes(1);
    expect(connection.stop).toHaveBeenCalled();
    expect(state.note).toBe('');
  });

  it('SK Order erased meanwhile: un 404 conserva lo que se ve, deja de leer y quita el texto', async () => {
    const { env, state, load, connection } = fakeEnv('RESERVED', [null]);
    startOrderLive(env);
    await tick(REFRESH_MS * 5);
    expect(load).toHaveBeenCalledTimes(1);
    expect(state.shown).toBe('RESERVED');
    expect(state.note).toBe('');
    expect(connection.stop).toHaveBeenCalled();
  });
}

function finalAtStartCases(): void {
  it('un pedido que ya empezó final no lee, no abre la conexión y no pone texto', async () => {
    const { env, state, load, connection } = fakeEnv('DELIVERED');
    startOrderLive(env);
    await tick(REFRESH_MS * 3);
    expect(load).not.toHaveBeenCalled();
    expect(connection.start).not.toHaveBeenCalled();
    expect(state.note).toBe('');
  });
}

function offlineCases(): void {
  it('SK Connection lost and back: el texto pasa a «Sin conexión» y vuelve al recuperarse', async () => {
    const { env, state, load } = fakeEnv('RESERVED', [new Error('sin red'), 'RESERVED']);
    startOrderLive(env);
    expect(state.note).toBe(LIVE_NOTE);
    await tick(REFRESH_MS);
    expect(state.note).toBe(OFFLINE_NOTE);
    await tick(REFRESH_MS);
    expect(state.note).toBe(LIVE_NOTE);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('un error de lectura conserva lo que se ve y no detiene el ciclo', async () => {
    const { env, state, load } = fakeEnv('RESERVING', [new Error('500')]);
    startOrderLive(env);
    await tick(REFRESH_MS * 2);
    expect(state.shown).toBe('RESERVING');
    expect(load).toHaveBeenCalledTimes(2);
  });
}

function hiddenCases(): void {
  it('SK Hidden tab: oculta, cierra la conexión y no lee', async () => {
    const { env, state, load, connection } = fakeEnv('RESERVED');
    startOrderLive(env);
    state.visible = false;
    state.onVisibility(false);
    await tick(REFRESH_MS * 3);
    expect(load).not.toHaveBeenCalled();
    expect(connection.stop).toHaveBeenCalled();
  });

  it('SK Back to the tab: al volver lee enseguida, abre la conexión y retoma el ciclo', async () => {
    const { env, state, load, connection } = fakeEnv('RESERVED', ['RESERVED_NEW']);
    startOrderLive(env);
    state.visible = false;
    state.onVisibility(false);
    state.visible = true;
    state.onVisibility(true);
    await tick(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(state.shown).toBe('RESERVED_NEW');
    expect(connection.start).toHaveBeenCalledTimes(2);
    await tick(REFRESH_MS);
    expect(load).toHaveBeenCalledTimes(2);
  });
}

function returnCases(): void {
  it('al volver con una lectura en curso hace otra al terminar', async () => {
    const { env, state, load } = fakeEnv('RESERVED');
    let release: (html: string) => void = noop;
    load.mockImplementationOnce(() => new Promise<string | null>((resolve) => (release = resolve)));
    startOrderLive(env);
    await tick(REFRESH_MS);
    expect(load).toHaveBeenCalledTimes(1);
    state.onVisibility(true);
    release('RESERVED');
    await tick(0);
    expect(load).toHaveBeenCalledTimes(2);
  });
}

function hiddenWhileReadingCases(): void {
  it('no repite la lectura si la pestaña se ocultó mientras leía', async () => {
    const { env, state, load } = fakeEnv('RESERVED');
    let release: (html: string) => void = noop;
    load.mockImplementationOnce(() => new Promise<string | null>((resolve) => (release = resolve)));
    startOrderLive(env);
    state.handlers?.ready();
    state.handlers?.changed();
    state.visible = false;
    release('RESERVED');
    await tick(0);
    expect(load).toHaveBeenCalledTimes(1);
  });
}

function connectionCases(): void {
  it('con ready lee una vez y con changed otra', async () => {
    const { env, state, load } = fakeEnv('RESERVED');
    startOrderLive(env);
    state.handlers?.ready();
    await tick(0);
    state.handlers?.changed();
    await tick(0);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('un changed durante una lectura hace otra al terminar, una sola aunque lleguen varios', async () => {
    const { env, state, load } = fakeEnv('RESERVED');
    let release: (html: string) => void = () => {};
    load.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    startOrderLive(env);
    state.handlers?.changed();
    state.handlers?.changed();
    state.handlers?.changed();
    expect(load).toHaveBeenCalledTimes(1);
    release('RESERVED');
    await tick(0);
    expect(load).toHaveBeenCalledTimes(2);
  });
}

describe('order-live: sigue', followingCases);
describe('order-live: pago tardío sin pares', expiredCases);
describe('order-live: ritmo', slowPaceCases);
describe('order-live: se detiene', stoppingCases);
describe('order-live: ya final', finalAtStartCases);
describe('order-live: lectura que falla', offlineCases);
describe('order-live: pestaña oculta', hiddenCases);
describe('order-live: volver y ocultar', returnCases);
describe('order-live: oculta mientras lee', hiddenWhileReadingCases);
describe('order-live: conexión en vivo', connectionCases);

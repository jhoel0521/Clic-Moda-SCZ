import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HEALTHY_MS,
  RENEW_MAX_MS,
  RETRY_JITTER_MS,
  RETRY_MS,
  SILENCE_MS,
  createLiveConnection,
  type Source,
} from './live-connection';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Listeners = Record<string, () => void>;

// Un EventSource falso: guarda sus oyentes y cuenta cuántos hay abiertos a la vez.
function fakeWorld(random = 0.5) {
  const sources: { listeners: Listeners; closed: boolean }[] = [];
  let maxOpen = 0;
  const open = vi.fn((): Source => {
    const mine = { listeners: {} as Listeners, closed: false };
    sources.push(mine);
    maxOpen = Math.max(maxOpen, sources.filter((source) => !source.closed).length);
    return {
      addEventListener: (type, listener) => (mine.listeners[type] = listener),
      close: () => (mine.closed = true),
    };
  });
  const handlers = { ready: vi.fn(), changed: vi.fn(), pace: vi.fn() };
  const connection = createLiveConnection(
    { open, random: () => random },
    '/pedido/x/vivo',
    handlers
  );
  const last = () => sources[sources.length - 1]!;
  return { open, handlers, connection, sources, last, maxOpen: () => maxOpen };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function openingCases(): void {
  it('abre la conexión con la dirección que le dan y escucha los cuatro mensajes', () => {
    const { open, connection, last } = fakeWorld();
    connection.start();
    expect(open).toHaveBeenCalledWith('/pedido/x/vivo');
    expect(Object.keys(last().listeners).sort()).toEqual(['changed', 'error', 'ping', 'ready']);
  });

  it('ready avisa, cambia el ritmo y changed avisa sin cambiarlo', () => {
    const { handlers, connection, last } = fakeWorld();
    connection.start();
    last().listeners.ready!();
    expect(handlers.pace).toHaveBeenCalledWith(true);
    expect(handlers.ready).toHaveBeenCalledTimes(1);
    last().listeners.changed!();
    expect(handlers.changed).toHaveBeenCalledTimes(1);
  });

  it('start dos veces no abre dos conexiones', () => {
    const { open, connection } = fakeWorld();
    connection.start();
    connection.start();
    expect(open).toHaveBeenCalledTimes(1);
  });
}

function unavailableCases(): void {
  it('SK Live connection unavailable: un error antes de ready lee cada 10 s y reintenta entre 30 y 35 s', async () => {
    const { open, handlers, connection, last } = fakeWorld(0.5);
    connection.start();
    last().listeners.error!();
    expect(handlers.pace).toHaveBeenLastCalledWith(false);
    expect(last().closed).toBe(true);
    await tick(RETRY_MS + RETRY_JITTER_MS * 0.5 - 1);
    expect(open).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(open).toHaveBeenCalledTimes(2);
  });
}

function retryWindowCases(): void {
  it('el reintento cae entre 30 y 35 s con cualquier azar', async () => {
    for (const [random, at] of [
      [0, RETRY_MS + 0 * RETRY_JITTER_MS],
      [0.999, RETRY_MS + 0.999 * RETRY_JITTER_MS],
    ] as const) {
      const { open, connection, last } = fakeWorld(random);
      connection.start();
      last().listeners.error!();
      await tick(at - 2);
      expect(open).toHaveBeenCalledTimes(1);
      await tick(2);
      expect(open).toHaveBeenCalledTimes(2);
    }
  });
}

function silentCases(): void {
  it('SK Silent connection: 60 s sin señales la cierra, lee cada 10 s y abre otra después', async () => {
    const { open, handlers, connection, last } = fakeWorld();
    connection.start();
    last().listeners.ready!();
    await tick(SILENCE_MS);
    expect(last().closed).toBe(true);
    expect(handlers.pace).toHaveBeenLastCalledWith(false);
    await tick(RETRY_MS + RETRY_JITTER_MS);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('un ping cuenta como señal y renueva el silencio', async () => {
    const { connection, last } = fakeWorld();
    connection.start();
    last().listeners.ready!();
    await tick(SILENCE_MS - 1);
    last().listeners.ping!();
    await tick(SILENCE_MS - 1);
    expect(last().closed).toBe(false);
    await tick(1);
    expect(last().closed).toBe(true);
  });
}

function renewedCases(): void {
  it('SK Connection renewed: una que dio ready y llevaba 60 s se reabre en 0 a 5 s sin cambiar el ritmo', async () => {
    const { open, handlers, connection, last } = fakeWorld(0.5);
    connection.start();
    last().listeners.ready!();
    handlers.pace.mockClear();
    await tick(HEALTHY_MS - 1);
    last().listeners.ping!();
    await tick(1);
    last().listeners.error!();
    expect(handlers.pace).not.toHaveBeenCalled();
    await tick(RENEW_MAX_MS * 0.5);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('una que se cierra antes de los 60 s con ready cuenta como falla', async () => {
    const { open, handlers, connection, last } = fakeWorld(0);
    connection.start();
    last().listeners.ready!();
    await tick(HEALTHY_MS - 1);
    last().listeners.error!();
    expect(handlers.pace).toHaveBeenLastCalledWith(false);
    await tick(RETRY_MS - 1);
    expect(open).toHaveBeenCalledTimes(1);
  });
}

function neverTwoCases(): void {
  it('SK API back after a restart: tras un corte vuelve a abrir y lee con ready', async () => {
    const { open, handlers, connection, last } = fakeWorld(0);
    connection.start();
    last().listeners.error!();
    await tick(RETRY_MS);
    expect(open).toHaveBeenCalledTimes(2);
    last().listeners.ready!();
    expect(handlers.ready).toHaveBeenCalledTimes(1);
  });
}

function stopCases(): void {
  it('nunca hay dos conexiones abiertas a la vez, tampoco con errores repetidos', async () => {
    const world = fakeWorld(0);
    world.connection.start();
    for (let round = 0; round < 3; round++) {
      world.last().listeners.error!();
      await tick(RETRY_MS + RETRY_JITTER_MS);
    }
    world.last().listeners.ready!();
    expect(world.maxOpen()).toBe(1);
  });

  it('stop cierra la conexión, cancela el reintento y los mensajes de una vieja no hacen nada', async () => {
    const { open, handlers, connection, last } = fakeWorld(0);
    connection.start();
    const old = last();
    connection.stop();
    expect(old.closed).toBe(true);
    old.listeners.ready!();
    old.listeners.error!();
    expect(handlers.ready).not.toHaveBeenCalled();
    await tick(RETRY_MS * 3);
    expect(open).toHaveBeenCalledTimes(1);
  });
}

describe('live-connection: abrir', openingCases);
describe('live-connection: no disponible', unavailableCases);
describe('live-connection: ventana del reintento', retryWindowCases);
describe('live-connection: silencio', silentCases);
describe('live-connection: renovar', renewedCases);
describe('live-connection: nunca dos', neverTwoCases);
describe('live-connection: parar', stopCases);

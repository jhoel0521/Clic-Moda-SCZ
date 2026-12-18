import { afterEach, expect, it, vi } from 'vitest';
import { currentSession } from './current-session';
import { encodeSession, type Session } from './session';

afterEach(() => vi.unstubAllGlobals());

const NOW = Date.parse('2026-12-17T12:00:00Z');
const HOUR = 3_600_000;
const user = { id: 'u', email: 'a@b.c', name: 'Ana', roles: ['GERENTE' as const] };
const cookie = (over: Partial<Session> = {}) =>
  encodeSession({ token: 'staff_x', user, renewedAt: NOW - 9 * HOUR, ...over });

const stubFetch = (status: number, body: unknown = user) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  );

it('sesión del panel — la API responde 200 y la copia sigue igual: activa, sin reescribir', async () => {
  stubFetch(200);

  const result = await currentSession(cookie(), NOW);

  expect(result).toMatchObject({ state: 'activa', rewrite: false });
});

it('sesión del panel — pasado 1 día se reescribe, y cambia la hora de la cookie', async () => {
  stubFetch(200);

  const result = await currentSession(cookie({ renewedAt: NOW - 25 * HOUR }), NOW);

  expect(result).toMatchObject({ state: 'activa', rewrite: true, session: { renewedAt: NOW } });
});

it('sesión del panel — si cambiaron los roles usa los nuevos y reescribe', async () => {
  stubFetch(200, { ...user, roles: ['ATENCION'] });

  const result = await currentSession(cookie(), NOW);

  expect(result).toMatchObject({ state: 'activa', rewrite: true, session: { user: { roles: ['ATENCION'] } } });
});

it('sesión del panel — 401 la da por cerrada', async () => {
  stubFetch(401, { message: 'x' });

  expect(await currentSession(cookie(), NOW)).toEqual({ state: 'cerrada' });
});

it('sesión del panel — 404 y 500 usan la copia sin comprobar', async () => {
  for (const status of [404, 500]) {
    stubFetch(status, { message: 'x' });

    expect(await currentSession(cookie(), NOW)).toMatchObject({ state: 'sin comprobar', session: { user } });
  }
});

it('sesión del panel — un corte de red usa la copia sin comprobar', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

  expect(await currentSession(cookie(), NOW)).toMatchObject({ state: 'sin comprobar' });
});

it('sesión del panel — más de 3 segundos sin respuesta usa la copia sin comprobar', async () => {
  const fetchMock = vi.fn().mockRejectedValue(new DOMException('timeout', 'TimeoutError'));
  vi.stubGlobal('fetch', fetchMock);

  const result = await currentSession(cookie(), NOW);

  expect(result).toMatchObject({ state: 'sin comprobar' });
  expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBeInstanceOf(AbortSignal);
});

it('sesión del panel — sin cookie o con una cookie rota está cerrada y no llama a la API', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  expect(await currentSession(undefined, NOW)).toEqual({ state: 'cerrada' });
  expect(await currentSession('no-es-json', NOW)).toEqual({ state: 'cerrada' });
  expect(fetchMock).not.toHaveBeenCalled();
});

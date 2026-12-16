import { describe, expect, it, vi } from 'vitest';
import type { AccountReply } from './account-api';
import { writeCart, type CartLine } from './cart';
import { finishSignIn, type FinishInput, type SignInApi } from './finish-sign-in';

const SET_COOKIES = ['clic_customer_sid=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax'];
const CTX = { session: null, oidc: null, clientIp: '203.0.113.7' };
const line = (sku: string, units = 1): CartLine => ({ slug: sku.toLowerCase(), sku, units });
const reply = <T>(status: number, body: T | null = null): AccountReply<T> => ({
  status,
  body,
  cookies: [],
});

// Una API falsa que registra el orden de las llamadas.
function fakeApi(over: Partial<SignInApi> = {}) {
  const calls: string[] = [];
  const api: SignInApi = {
    getSavedCart: vi.fn(() => {
      calls.push('getSavedCart');
      return Promise.resolve(reply(200, { lines: [line('SAN-37-BEI')] }));
    }),
    putSavedCart: vi.fn((_ctx, lines: readonly CartLine[]) => {
      calls.push(`putSavedCart:${String(lines.length)}`);
      return Promise.resolve(reply(200));
    }),
    claimOrder: vi.fn((_ctx, id: string) => {
      calls.push(`claimOrder:${id}`);
      return Promise.resolve(reply(200));
    }),
    ...over,
  };
  return { api, calls };
}

// Una jarra de cookies en memoria.
function fakeJar(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    get: (name: string) => (values.has(name) ? { value: values.get(name)! } : undefined),
    set: (name: string, value: string) => void values.set(name, value),
    delete: (name: string) => void values.delete(name),
  };
}

function run(over: Partial<FinishInput> = {}, jar = fakeJar(), api = fakeApi()) {
  const input: FinishInput = {
    cookies: jar,
    api: api.api,
    ctx: CTX,
    setCookies: SET_COOKIES,
    account: { profileComplete: true },
    volver: '/p/sandalia-mia',
    rules: { maxPairs: 2, maxLines: 5 },
    secure: false,
    ...over,
  };
  return { done: finishSignIn(input), jar, api };
}

function orderCases(): void {
  it('guarda la sesión, junta el carrito y reclama, en ese orden', async () => {
    const jar = fakeJar({ carrito: writeCart([line('BOT-38-NEG')]), ultimo_pedido: 'ped-1' });
    const { done, api } = run({}, jar);
    expect(await done).toBe('/p/sandalia-mia');
    expect(jar.values.get('cuenta')).toBe('abc');
    expect(api.calls).toEqual(['getSavedCart', 'putSavedCart:2', 'claimOrder:ped-1']);
  });

  it('las llamadas ya llevan la sesión nueva', async () => {
    const { done, api } = run();
    await done;
    expect(vi.mocked(api.api.getSavedCart).mock.calls[0]?.[0].session).toBe('abc');
  });

  it('la cookie del carrito queda con el resultado de juntar', async () => {
    const jar = fakeJar({ carrito: writeCart([line('BOT-38-NEG')]) });
    await run({}, jar).done;
    expect(JSON.parse(jar.values.get('carrito') ?? '[]')).toEqual([
      line('SAN-37-BEI'),
      line('BOT-38-NEG'),
    ]);
  });
}

function claimCases(): void {
  it('sin ultimo_pedido no reclama', async () => {
    const { done, api } = run();
    await done;
    expect(api.calls.some((call) => call.startsWith('claimOrder'))).toBe(false);
  });
}

function failureCases(): void {
  it('SAP Claim fails: un 404 del reclamo no corta', async () => {
    const api = fakeApi({ claimOrder: vi.fn(() => Promise.resolve(reply(404))) });
    const { done } = run({}, fakeJar({ ultimo_pedido: 'ped-1' }), api);
    expect(await done).toBe('/p/sandalia-mia');
  });

  it('un paso que lanza no impide los siguientes ni la entrada', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const api = fakeApi({ getSavedCart: vi.fn(() => Promise.reject(new Error('caída'))) });
    const { done } = run({}, fakeJar({ ultimo_pedido: 'ped-1' }), api);
    expect(await done).toBe('/p/sandalia-mia');
    expect(api.calls).toEqual(['claimOrder:ped-1']);
  });
}

function destinationCases(): void {
  it('un volver externo da /cuenta', async () => {
    expect(await run({ volver: 'https://otro.sitio' }).done).toBe('/cuenta');
    expect(await run({ volver: '//otro.sitio' }).done).toBe('/cuenta');
  });

  it('con el perfil incompleto va a /cuenta/perfil?volver=<destino>', async () => {
    const { done } = run({ account: { profileComplete: false }, volver: '/carrito' });
    expect(await done).toBe('/cuenta/perfil?volver=/carrito');
  });

  it('si el carrito dejó líneas fuera y vuelve a /carrito, lleva el aviso', async () => {
    const jar = fakeJar({ carrito: writeCart([line('A-1'), line('B-1')]) });
    expect(await run({ volver: '/carrito' }, jar).done).toBe('/carrito?aviso=carrito-fuera');
  });
}

describe('finishSignIn', () => {
  orderCases();
  claimCases();
  failureCases();
  destinationCases();
});

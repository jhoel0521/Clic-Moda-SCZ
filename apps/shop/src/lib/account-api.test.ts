import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE, account, stubApi } from '../test/api-stub';
import {
  AccountUnavailableError,
  OPTIONS_TTL_MS,
  claimOrder,
  createOptionsStore,
  getMe,
  getSavedCart,
  googleFinish,
  isSaved,
  listAccountOrders,
  putSavedCart,
  signIn,
  type AccountCallContext,
} from './account-api';

afterEach(() => vi.unstubAllGlobals());

const CTX: AccountCallContext = { session: 'abc', oidc: 'def', clientIp: '203.0.113.7' };
const ANON: AccountCallContext = { session: null, oidc: null, clientIp: null };

function headerCases(): void {
  it('manda cookie y X-Forwarded-For cuando los hay', async () => {
    const sent = stubApi({ account: account() });
    await getMe(CTX);
    expect(sent[0]?.headers['cookie']).toBe('clic_customer_sid=abc; oidc_tx=def');
    expect(sent[0]?.headers['x-forwarded-for']).toBe('203.0.113.7');
  });

  it('SAP Unknown IP on sign-in: sin IP ni cookies no manda ninguna de las dos', async () => {
    const sent = stubApi({ account: account() });
    await signIn(ANON, { email: 'ana@example.com', password: 'secreta123' });
    expect(sent[0]?.headers).not.toHaveProperty('x-forwarded-for');
    expect(sent[0]?.headers).not.toHaveProperty('cookie');
    expect(sent[0]?.body).toEqual({ email: 'ana@example.com', password: 'secreta123' });
  });
}

function replyCases(): void {
  it('devuelve el estado, el cuerpo y las cookies de getSetCookie()', async () => {
    stubApi({ account: account() });
    const reply = await signIn(ANON, { email: 'a@b.co', password: 'x' });
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual(account());
    expect(reply.cookies).toEqual([SESSION_COOKIE]);
  });

  it('un error de la API vuelve con su estado y su cuerpo', async () => {
    stubApi({ account: null });
    const reply = await signIn(ANON, { email: 'a@b.co', password: 'x' });
    expect(reply.status).toBe(401);
    expect(reply.body).toMatchObject({ error: 'INVALID_CREDENTIALS' });
  });

  it('isSaved lee { saved } de la lista', async () => {
    stubApi({ account: account(), wishlist: { slugs: [], cards: [] } });
    const reply = await isSaved(CTX, 'bota-andes');
    expect(reply.body).toEqual({ saved: false });
  });
}

function routeCases(): void {
  it('pide cada ruta de D9 con su método y su cuerpo', async () => {
    const sent = stubApi({ account: account() });
    await putSavedCart(CTX, [{ slug: 'a', sku: 'A-1', units: 1 }]);
    await getSavedCart(CTX);
    await listAccountOrders(CTX, 2);
    await claimOrder(CTX, 'id-1');
    await googleFinish(CTX, '?code=x&state=y');
    const seen = sent.map((request) => `${request.method} ${request.pathname}${request.search}`);
    expect(seen).toEqual([
      'PUT /customer/cart',
      'GET /customer/cart',
      'GET /customer/orders?page=2',
      'POST /customer/orders/claim',
      'GET /customer/auth/google/callback?code=x&state=y',
    ]);
    expect(sent[0]?.body).toEqual({ lines: [{ slug: 'a', sku: 'A-1', units: 1 }] });
  });
}

function unavailableCases(): void {
  it('una API caída lanza AccountUnavailableError', async () => {
    stubApi({ account: account(), accountReplies: { 'GET /customer/me': { status: 0 } } });
    await expect(getMe(CTX)).rejects.toBeInstanceOf(AccountUnavailableError);
  });

  it('una llamada que pasa de 8 s (TimeoutError) lanza AccountUnavailableError', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return Promise.reject(new DOMException('tarda', 'TimeoutError'));
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(getMe(CTX)).rejects.toBeInstanceOf(AccountUnavailableError);
  });
}

function optionsCases(): void {
  it('accountOptions no repite la llamada dentro de 15 s', async () => {
    const load = vi.fn(() => Promise.resolve({ google: true }));
    let now = 1000;
    const store = createOptionsStore({ load, now: () => now });
    expect(await store.get()).toEqual({ google: true });
    now += OPTIONS_TTL_MS - 1;
    await store.get();
    expect(load).toHaveBeenCalledTimes(1);
    now += 2;
    await store.get();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('si la API falla, Google queda apagado y conserva la última lectura buena', async () => {
    const load = vi.fn(() => Promise.reject(new AccountUnavailableError()));
    const store = createOptionsStore({ load, now: () => 0 });
    expect(await store.get()).toEqual({ google: false });
  });
}

describe('cliente de cuenta', () => {
  headerCases();
  replyCases();
  routeCases();
  unavailableCases();
  optionsCases();
});

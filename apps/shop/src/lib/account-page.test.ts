import { afterEach, describe, expect, it, vi } from 'vitest';
import { account, stubApi } from '../test/api-stub';
import { isUnavailable, loadAccount, type AccountPageContext } from './account-page';

afterEach(() => vi.unstubAllGlobals());

// Un contexto de página falso con las cookies que se le den.
function fakePage(cookies: Record<string, string> = {}) {
  const jar = new Map(Object.entries(cookies));
  const page: AccountPageContext = {
    cookies: {
      get: (name) => (jar.has(name) ? { value: jar.get(name)! } : undefined),
      delete: (name) => void jar.delete(name),
    },
    locals: { clientIp: '203.0.113.7' },
    redirect: (path, status = 302) => new Response(null, { status, headers: { location: path } }),
  };
  return { page, jar };
}

const SESSION = { cuenta: 'abc' };
const location = (loaded: unknown): string | null =>
  loaded instanceof Response ? loaded.headers.get('location') : null;

function redirectCases(): void {
  it('sin cookie: 303 a /cuenta/entrar?volver=<path> y no llama a la API', async () => {
    const sent = stubApi({ account: account() });
    const loaded = await loadAccount(fakePage().page, '/cuenta/pedidos');
    expect((loaded as Response).status).toBe(303);
    expect(location(loaded)).toBe('/cuenta/entrar?volver=/cuenta/pedidos');
    expect(sent).toHaveLength(0);
  });

  it('SAP Session rejected: con 401 borra `cuenta` y va a entrar con el aviso', async () => {
    stubApi({ account: null });
    const { page, jar } = fakePage(SESSION);
    const loaded = await loadAccount(page, '/cuenta/pedidos');
    expect(location(loaded)).toBe('/cuenta/entrar?volver=/cuenta/pedidos&aviso=sesion-vencida');
    expect(jar.has('cuenta')).toBe(false);
  });

  it('SAP Incomplete profile on an account page: 303 a /cuenta/perfil', async () => {
    stubApi({ account: account({ profileComplete: false, phone: null }) });
    const loaded = await loadAccount(fakePage(SESSION).page, '/cuenta/datos');
    expect(location(loaded)).toBe('/cuenta/perfil?volver=/cuenta/datos');
  });
}

function openCases(): void {
  it('una página que no exige el perfil abre aunque esté incompleto', async () => {
    stubApi({ account: account({ profileComplete: false, phone: null }) });
    const loaded = await loadAccount(fakePage(SESSION).page, '/cuenta/perfil');
    expect(loaded).toMatchObject({ account: { profileComplete: false } });
  });

  it('una cuenta completa da la cuenta y el contexto con sesión e IP', async () => {
    stubApi({ account: account() });
    const loaded = await loadAccount(fakePage(SESSION).page, '/cuenta');
    expect(loaded).toEqual({
      account: account(),
      ctx: { session: 'abc', oidc: null, clientIp: '203.0.113.7' },
    });
  });
}

function downCases(): void {
  it('SAP API down on an account page: unavailable y la cookie sigue', async () => {
    stubApi({ account: account(), accountReplies: { 'GET /customer/me': { status: 0 } } });
    const { page, jar } = fakePage(SESSION);
    const loaded = await loadAccount(page, '/cuenta/datos');
    expect(isUnavailable(loaded)).toBe(true);
    expect(jar.has('cuenta')).toBe(true);
  });

  it('un 502 de la API también es unavailable', async () => {
    stubApi({ account: account(), accountReplies: { 'GET /customer/me': { status: 502 } } });
    expect(isUnavailable(await loadAccount(fakePage(SESSION).page, '/cuenta'))).toBe(true);
  });
}

describe('loadAccount', () => {
  redirectCases();
  openCases();
  downCases();
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { account } from '../test/api-stub';
import { callsTo, visit, type Visit } from '../test/account-harness';
import Google from './cuenta/google.astro';
import Regreso from './cuenta/google/regreso.astro';

afterEach(() => vi.unstubAllGlobals());

const start = (options: Visit = {}) =>
  visit(Google, '/cuenta/google', {
    method: 'POST',
    form: { volver: '/p/sandalia-mia' },
    ...options,
  });
const back = (options: Visit = {}) =>
  visit(Regreso, '/cuenta/google/regreso?code=x&state=s1', {
    cookies: { cuenta_google: 'tx1', cuenta_volver: '/carrito' },
    ...options,
  });
const finishWith = (status: number) => ({
  accountReplies: { 'GET /customer/auth/google/callback': { status } },
});

function startCases(): void {
  it('SAP Start with Google: 303 a la dirección de la API y la cookie cuenta_google', async () => {
    const seen = await start();
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('https://accounts.google.test/auth?state=s1');
    expect(seen.cookie('cuenta_google')?.value).toBe('tx1');
    expect(seen.cookie('cuenta_volver')?.value).toBe('/p/sandalia-mia');
  });

  it('el destino de afuera se guarda como /cuenta', async () => {
    const seen = await start({ form: { volver: 'https://otro.sitio' } });
    expect(seen.cookie('cuenta_volver')?.value).toBe('/cuenta');
  });

  it('un GET a /cuenta/google responde 405', async () => {
    const seen = await visit(Google, '/cuenta/google');
    expect(seen.response.status).toBe(405);
    expect(seen.api).toHaveLength(0);
  });

  it('si la API falla vuelve a entrar con el aviso', async () => {
    const accountReplies = { 'GET /customer/auth/google/login': { status: 0 } };
    const seen = await start({ world: { accountReplies } });
    expect(seen.location).toBe('/cuenta/entrar?aviso=google-error');
  });
}

function backCases(): void {
  it('SAP Back from Google: guarda cuenta, borra las de Google y va a su destino', async () => {
    const seen = await back({ world: { account: account() } });
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/carrito');
    expect(seen.cookie('cuenta')?.value).toBe('abc');
    expect(seen.cookie('cuenta_google')?.flags.join(' ')).toMatch(/Max-Age=0|Expires/i);
    expect(seen.cookie('cuenta_volver')?.flags.join(' ')).toMatch(/Max-Age=0|Expires/i);
  });

  it('reenvía la consulta, cuenta_google y la IP a la API', async () => {
    const seen = await back({ world: { account: account() }, locals: { clientIp: '203.0.113.7' } });
    const [call] = callsTo(seen.api, 'GET', '/customer/auth/google/callback');
    expect(call?.search).toBe('?code=x&state=s1');
    expect(call?.headers['cookie']).toContain('oidc_tx=tx1');
    expect(call?.headers['x-forwarded-for']).toBe('203.0.113.7');
  });

  it('con el perfil incompleto va a /cuenta/perfil?volver=<destino>', async () => {
    const incomplete = account({ name: null, phone: null, profileComplete: false });
    const seen = await back({ world: { account: incomplete } });
    expect(seen.location).toBe('/cuenta/perfil?volver=/carrito');
  });
}

function failureCases(): void {
  it('SAP Cancelled at Google: 400 vuelve a entrar con el aviso y sin las cookies', async () => {
    const seen = await back({ world: finishWith(400) });
    expect(seen.location).toBe('/cuenta/entrar?aviso=google-error');
    expect(seen.cookie('cuenta')).toBeUndefined();
    expect(seen.cookie('cuenta_google')?.flags.join(' ')).toMatch(/Max-Age=0|Expires/i);
    expect(seen.cookie('cuenta_volver')?.flags.join(' ')).toMatch(/Max-Age=0|Expires/i);
  });
}

function unavailableCases(): void {
  it('SAP Google unavailable: 502 da el mismo aviso', async () => {
    expect((await back({ world: finishWith(502) })).location).toBe(
      '/cuenta/entrar?aviso=google-error'
    );
  });

  it('un 401 y una API caída también dan el aviso', async () => {
    expect((await back({ world: finishWith(401) })).location).toBe(
      '/cuenta/entrar?aviso=google-error'
    );
    const down = { accountReplies: { 'GET /customer/auth/google/callback': { status: 0 } } };
    expect((await back({ world: down })).location).toBe('/cuenta/entrar?aviso=google-error');
  });

  it('SAP Google email not verified on the shop: 403 pide entrar con correo y contraseña', async () => {
    const seen = await back({ world: finishWith(403) });
    expect(seen.location).toBe('/cuenta/entrar?aviso=google-sin-verificar');
    expect(seen.cookie('cuenta_google')).toBeDefined();
  });
}

describe('entrar con Google', () => {
  startCases();
  backCases();
  failureCases();
  unavailableCases();
});

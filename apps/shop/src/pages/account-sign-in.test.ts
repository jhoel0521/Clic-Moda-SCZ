import { afterEach, describe, expect, it, vi } from 'vitest';
import { withWhatsapp, account } from '../test/api-stub';
import { buttons, callsTo, visibleText, visit, type Visit } from '../test/account-harness';
import Crear from './cuenta/crear.astro';
import Entrar from './cuenta/entrar.astro';

afterEach(() => vi.unstubAllGlobals());

const ORDER_1 = '3f6c0a52-0000-4000-8000-000000000001';
const ORDER_2 = '3f6c0a52-0000-4000-8000-000000000002';
const CREDENTIALS = { correo: 'ana@example.com', clave: 'secreta123' };
const signIn = (options: Visit = {}, query = '') =>
  visit(Entrar, `/cuenta/entrar${query}`, { method: 'POST', form: CREDENTIALS, ...options });
const signUp = (options: Visit = {}, query = '') =>
  visit(Crear, `/cuenta/crear${query}`, { method: 'POST', form: CREDENTIALS, ...options });
const session = { account: account() };

function pageCases(): void {
  it('SAP Google not active: sin «Entrar con Google»', async () => {
    const html = await (await visit(Entrar, '/cuenta/entrar')).text();
    expect(html).not.toContain('Entrar con Google');
  });

  it('SAP Google active: «Entrar con Google» es un POST a /cuenta/google', async () => {
    const world = { accountOptions: { google: true } };
    const html = await (await visit(Entrar, '/cuenta/entrar', { world })).text();
    expect(html).toMatch(/<form[^>]*method="post"[^>]*action="\/cuenta\/google"/);
    expect(html).toContain('Entrar con Google');
  });

  it('SAP Buying without an account: dice que se puede comprar y enlaza al catálogo', async () => {
    const html = await (await visit(Entrar, '/cuenta/entrar')).text();
    expect(visibleText(html)).toContain('También puedes comprar sin cuenta');
    expect(html).toContain('href="/catalogo"');
  });
}

function recoverCases(): void {
  it('SAP How to recover the password: escribe a la tienda, con enlace al chat', async () => {
    const world = { settings: withWhatsapp() };
    const html = await (await visit(Entrar, '/cuenta/entrar', { world })).text();
    expect(visibleText(html)).toContain(
      '¿Olvidaste tu contraseña? Escribe a la tienda por WhatsApp'
    );
    expect(html).toContain('href="https://wa.me/59171234567?text=');
  });

  it('SAP One primary action: un solo botón principal, «Entrar»', async () => {
    const world = { accountOptions: { google: true } };
    const html = await (await visit(Entrar, '/cuenta/entrar', { world })).text();
    const primary = buttons(html).filter((tag) => tag.includes('btn-primary'));
    expect(primary).toHaveLength(1);
    expect(visibleText(html)).toContain('Entrar con Google');
    expect(visibleText(html)).toContain('Crear cuenta');
  });
}

function headerCases(): void {
  it('SAP Privacy notice: crear dice lo de la política con enlace a /privacidad', async () => {
    const html = await (await visit(Crear, '/cuenta/crear')).text();
    expect(visibleText(html)).toContain('Al crear tu cuenta aceptas la política de privacidad');
    expect(html).toContain('href="/privacidad"');
  });

  it('SAP Headers of an account page: privada y noindex en las dos', async () => {
    for (const [page, path] of [
      [Entrar, '/cuenta/entrar'],
      [Crear, '/cuenta/crear'],
    ] as const) {
      const seen = await visit(page, path);
      expect(seen.response.headers.get('cache-control')).toBe('private, no-store');
      expect(seen.response.headers.get('x-robots-tag')).toContain('noindex');
      expect(await seen.text()).toContain('content="noindex"');
    }
  });
}

function signInCases(): void {
  it('SAP Wrong email or password: el aviso junto al formulario y el correo conservado', async () => {
    const seen = await signIn({ world: { account: null } });
    const html = await seen.text();
    expect(seen.response.status).toBe(200);
    expect(html).toContain('El correo o la contraseña no coinciden');
    expect(html).toContain('value="ana@example.com"');
    expect(seen.cookie('cuenta')).toBeUndefined();
  });

  it('SAP Back to the product: entra, guarda la cookie y vuelve al producto', async () => {
    const seen = await signIn({ world: session }, '?volver=/p/sandalia-mia');
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/p/sandalia-mia');
    expect(seen.cookie('cuenta')?.value).toBe('abc');
  });

  it('SAP Foreign destination: volver externo termina en /cuenta', async () => {
    for (const volver of ['https://otro.sitio', '//otro.sitio']) {
      const seen = await signIn({ world: session, form: { ...CREDENTIALS, volver } });
      expect(seen.location).toBe('/cuenta');
    }
  });
}

function hiddenCases(): void {
  it('SAP Hidden characters in the destination: controles y barra invertida terminan en /cuenta', async () => {
    for (const volver of ['/\t/otro.sitio', '/p\\otro']) {
      const seen = await signIn({ world: session, form: { ...CREDENTIALS, volver } });
      expect(seen.location).toBe('/cuenta');
    }
  });

  it('SAP Without JavaScript: el POST de formulario responde 303 con la sesión', async () => {
    const seen = await signIn({ world: session });
    expect(seen.response.status).toBe(303);
    expect(seen.cookie('cuenta')?.flags.join(' ')).toMatch(/HttpOnly/i);
  });
}

function signUpCases(): void {
  it('SAP Account created goes to the profile: 303 a /cuenta/perfil?volver=/carrito con la cookie', async () => {
    const seen = await signUp({}, '?volver=/carrito');
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/cuenta/perfil?volver=/carrito');
    expect(seen.cookie('cuenta')?.value).toBe('abc');
  });

  it('SAP Email already registered: el mensaje junto al correo, con enlace a entrar', async () => {
    const message = 'Ese correo ya tiene cuenta. Entra con tu contraseña o con Google';
    const accountReplies = {
      'POST /customer/auth/signup': {
        status: 422,
        body: { issues: [{ field: 'email', message }] },
      },
    };
    const html = await (await signUp({ world: { accountReplies } })).text();
    expect(html).toContain(message);
    expect(html).toContain('value="ana@example.com"');
    expect(html).toContain('href="/cuenta/entrar"');
  });
}

function claimCases(): void {
  it('SAP Order made before creating the account: la API recibe el reclamo de ultimo_pedido', async () => {
    const seen = await signUp({ cookies: { ultimo_pedido: ORDER_1 } });
    const [claim] = callsTo(seen.api, 'POST', '/customer/orders/claim');
    expect(claim?.body).toEqual({ orderId: ORDER_1 });
  });

  it('SAP Two orders made before creating the account: se reclaman los dos', async () => {
    const seen = await signUp({ cookies: { ultimo_pedido: `${ORDER_2}.${ORDER_1}` } });
    const claims = callsTo(seen.api, 'POST', '/customer/orders/claim');
    expect(claims.map((claim) => claim.body)).toEqual([{ orderId: ORDER_2 }, { orderId: ORDER_1 }]);
  });

  it('SAP Orders made before signing in to an existing account: entrar los reclama', async () => {
    const world = { account: account() };
    const cookies = { ultimo_pedido: `${ORDER_2}.${ORDER_1}` };
    const seen = await signIn({ world, cookies });
    const claims = callsTo(seen.api, 'POST', '/customer/orders/claim');
    expect(claims.map((claim) => claim.body)).toEqual([{ orderId: ORDER_2 }, { orderId: ORDER_1 }]);
  });
}

function olderCases(): void {
  it('SK Older order page: se reclaman los pedidos de la cookie y no el de la página', async () => {
    const seen = await signUp({
      cookies: { ultimo_pedido: ORDER_1 },
      form: { ...CREDENTIALS, volver: '/pedido/otro' },
    });
    const claims = callsTo(seen.api, 'POST', '/customer/orders/claim');
    expect(claims.map((claim) => claim.body)).toEqual([{ orderId: ORDER_1 }]);
    expect(seen.location).toBe('/cuenta/perfil?volver=/pedido/otro');
  });

  it('SAP Claim fails: un 404 del reclamo no impide llegar al destino', async () => {
    const accountReplies = { 'POST /customer/orders/claim': { status: 404 } };
    const seen = await signUp({
      cookies: { ultimo_pedido: `${ORDER_2}.${ORDER_1}` },
      world: { accountReplies },
    });
    expect(seen.location).toBe('/cuenta/perfil?volver=/cuenta');
  });
}

function ipCases(): void {
  it('SAP Two customers sign up: la API recibe la IP de cada una', async () => {
    const first = await signUp({ locals: { clientIp: '203.0.113.7' } });
    const second = await signUp({ locals: { clientIp: '198.51.100.20' } });
    const ipOf = (seen: typeof first) =>
      callsTo(seen.api, 'POST', '/customer/auth/signup')[0]?.headers['x-forwarded-for'];
    expect(ipOf(first)).toBe('203.0.113.7');
    expect(ipOf(second)).toBe('198.51.100.20');
  });
}

describe('entrar y crear la cuenta', () => {
  pageCases();
  recoverCases();
  headerCases();
  signInCases();
  hiddenCases();
  signUpCases();
  claimCases();
  olderCases();
  ipCases();
});

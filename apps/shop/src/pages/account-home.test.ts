import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { account } from '../test/api-stub';
import { callsTo, visibleText, visit, type Visit } from '../test/account-harness';
import Datos from './cuenta/datos.astro';
import Entrar from './cuenta/entrar.astro';
import Inicio from './cuenta/index.astro';
import Salir from './cuenta/salir.astro';

afterEach(() => vi.unstubAllGlobals());

const COOKIES = { cuenta: 'abc' };
const open = (page: typeof Inicio, path: string, options: Visit = {}) =>
  visit(page, path, { cookies: COOKIES, world: { account: account() }, ...options });
const postData = (form: Record<string, string>, options: Visit = {}) =>
  open(Datos, '/cuenta/datos', { method: 'POST', form, ...options });
// Borrada de verdad: vence ya (Max-Age=0 o una fecha de 1970), no solo se pisa su valor.
const deleted = (flags?: string[]): boolean =>
  /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(flags?.join(' ') ?? '');

function homeCases(): void {
  it('SAP Account without a session: 303 a entrar con volver', async () => {
    const seen = await visit(Inicio, '/cuenta');
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/cuenta/entrar?volver=/cuenta');
  });

  it('saluda por el nombre y lleva a pedidos, lista y datos, con «Cerrar sesión» por POST', async () => {
    const html = await (await open(Inicio, '/cuenta')).text();
    expect(visibleText(html)).toContain('Hola, Ana');
    for (const href of ['/cuenta/pedidos', '/cuenta/deseos', '/cuenta/datos']) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).toMatch(/<form[^>]*method="post"[^>]*action="\/cuenta\/salir"/);
    expect(visibleText(html)).toContain('Cerrar sesión');
  });

  it('SAP Incomplete profile on an account page: /cuenta/datos lleva al perfil', async () => {
    const world = { account: account({ phone: null, profileComplete: false }) };
    const seen = await open(Datos, '/cuenta/datos', { world });
    expect(seen.location).toBe('/cuenta/perfil?volver=/cuenta/datos');
  });
}

function signOutCases(): void {
  it('SAP Sign out from the account: logout, cookies borradas y 303 a /', async () => {
    const cookies = {
      ...COOKIES,
      carrito: '[]',
      ultimo_pedido: '3f6c0a52-0000-4000-8000-000000000012',
    };
    const seen = await open(Salir, '/cuenta/salir', { method: 'POST', cookies });
    expect(callsTo(seen.api, 'POST', '/customer/auth/logout')).toHaveLength(1);
    for (const name of ['cuenta', 'carrito', 'ultimo_pedido']) {
      expect(deleted(seen.cookie(name)?.flags)).toBe(true);
    }
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/');
  });
}

const EVERYWHERE = 'POST /customer/auth/logout/all';
const ALL_COOKIES = {
  ...COOKIES,
  carrito: '[]',
  ultimo_pedido: '3f6c0a52-0000-4000-8000-000000000012',
};
const signOutAll = (options: Visit = {}) =>
  open(Salir, '/cuenta/salir', { method: 'POST', form: { todos: 'si' }, ...options });

function everywhereCases(): void {
  it('SAP Signed out of two phones: 204 borra las tres cookies y lleva a entrar con el aviso', async () => {
    const seen = await signOutAll({ cookies: ALL_COOKIES });
    expect(callsTo(seen.api, 'POST', '/customer/auth/logout/all')).toHaveLength(1);
    expect(callsTo(seen.api, 'POST', '/customer/auth/logout')).toHaveLength(0);
    for (const name of ['cuenta', 'carrito', 'ultimo_pedido']) {
      expect(deleted(seen.cookie(name)?.flags)).toBe(true);
    }
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/cuenta/entrar?aviso=salir-todos-ok');
  });

  it('SAP Session already ended while signing out everywhere: 401 borra solo `cuenta`', async () => {
    const accountReplies = { [EVERYWHERE]: { status: 401 } };
    const seen = await signOutAll({
      cookies: ALL_COOKIES,
      world: { account: account(), accountReplies },
    });
    expect(deleted(seen.cookie('cuenta')?.flags)).toBe(true);
    expect(seen.cookie('carrito')).toBeUndefined();
    expect(seen.cookie('ultimo_pedido')).toBeUndefined();
    expect(seen.location).toBe('/cuenta/entrar?volver=/cuenta/datos&aviso=sesion-ya-cerrada');
  });
}

function everywhereNoCookieCases(): void {
  it('con `todos=si` y sin cookie `cuenta` no llama a la API y cuenta como 401', async () => {
    const seen = await signOutAll({ cookies: {} });
    expect(seen.api.filter((call) => call.pathname.startsWith('/customer/'))).toEqual([]);
    expect(seen.location).toBe('/cuenta/entrar?volver=/cuenta/datos&aviso=sesion-ya-cerrada');
  });
}

function everywhereFailureCases(): void {
  it('SAP API down while signing out everywhere: vuelve a Mis datos con el aviso y conserva las cookies', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const accountReplies = { [EVERYWHERE]: { status: 0 } };
    const seen = await signOutAll({
      cookies: ALL_COOKIES,
      world: { account: account(), accountReplies },
    });
    expect(seen.location).toBe('/cuenta/datos?aviso=salir-todos-error');
    expect(
      seen.cookies.filter((cookie) => /^(cuenta|carrito|ultimo_pedido)=/.test(cookie))
    ).toEqual([]);
  });
}

function everywhereOtherCases(): void {
  it('un 500 de la API cuenta como error: conserva las cookies', async () => {
    const accountReplies = { [EVERYWHERE]: { status: 500 } };
    const seen = await signOutAll({
      cookies: ALL_COOKIES,
      world: { account: account(), accountReplies },
    });
    expect(seen.location).toBe('/cuenta/datos?aviso=salir-todos-error');
    expect(seen.cookie('cuenta')).toBeUndefined();
  });

  it('con otro valor de `todos` sigue el camino de siempre', async () => {
    const seen = await signOutAll({ form: { todos: 'no' }, cookies: ALL_COOKIES });
    expect(callsTo(seen.api, 'POST', '/customer/auth/logout')).toHaveLength(1);
    expect(callsTo(seen.api, 'POST', EVERYWHERE.slice(5))).toHaveLength(0);
    expect(seen.location).toBe('/');
  });
}

function everywhereCardCases(): void {
  it('Mis datos trae la tarjeta al final, también para una cuenta de Google', async () => {
    const world = { account: account({ hasPassword: false, hasGoogle: true }) };
    const html = await (await open(Datos, '/cuenta/datos', { world })).text();
    expect(html).toMatch(/<form[^>]*method="post"[^>]*action="\/cuenta\/salir"/);
    expect(html).toContain('name="todos" value="si"');
    const text = visibleText(html);
    expect(text).toContain('¿Perdiste un teléfono?');
    expect(text).toContain('Cerrar sesión en todos mis dispositivos');
  });
}

function everywhereNoticeCases(): void {
  it('solo muestra el aviso `salir-todos-error`, con role="alert"', async () => {
    const html = await (await open(Datos, '/cuenta/datos?aviso=salir-todos-error')).text();
    expect(html).toMatch(
      /role="alert"[^>]*>\s*No pudimos cerrar tus sesiones\. Intenta de nuevo\./
    );
    for (const code of ['salir-todos-ok', 'sesion-ya-cerrada', 'sesion-vencida', 'x']) {
      const other = await (await open(Datos, `/cuenta/datos?aviso=${code}`)).text();
      expect(visibleText(other), code).not.toContain('Intenta de nuevo');
      expect(visibleText(other), code).not.toContain('Cerraste la sesión');
    }
  });

  it('también lo muestra cuando la API no deja abrir la cuenta', async () => {
    const accountReplies = { 'GET /customer/me': { status: 0 } };
    const seen = await open(Datos, '/cuenta/datos?aviso=salir-todos-error', {
      world: { account: account(), accountReplies },
    });
    const text = visibleText(await seen.text());
    expect(text).toContain('No pudimos abrir tu cuenta');
    expect(text).toContain('No pudimos cerrar tus sesiones. Intenta de nuevo.');
  });
}

function sharedCases(): void {
  it('SC Shared phone: salir no toca el carrito guardado y al entrar otra vez vuelve', async () => {
    const saved = [{ slug: 'sandalia-mia', sku: 'MIA-37-BEI', units: 1 }];
    const out = await open(Salir, '/cuenta/salir', {
      method: 'POST',
      cookies: { ...COOKIES, carrito: JSON.stringify(saved) },
      world: { account: account(), savedCart: saved },
    });
    expect(callsTo(out.api, 'PUT', '/customer/cart')).toHaveLength(0);
    const back = await visit(Entrar, '/cuenta/entrar', {
      method: 'POST',
      form: { correo: 'ana@example.com', clave: 'secreta123' },
      world: { account: account(), savedCart: saved },
    });
    expect(JSON.parse(back.cookie('carrito')?.value ?? '[]')).toEqual(saved);
  });
}

function getCases(): void {
  it('un GET a /cuenta/salir responde 405 y no cierra la sesión', async () => {
    const seen = await open(Salir, '/cuenta/salir');
    expect(seen.response.status).toBe(405);
    expect(callsTo(seen.api, 'POST', '/customer/auth/logout')).toHaveLength(0);
  });

  it('SAP Cross-site sign-out: la protección de origen de Astro está activa para todo POST', () => {
    // El contenedor de pruebas no corre `checkOrigin`; el 403 real lo comprueba `check:proxy`.
    const config = readFileSync(new URL('../../astro.config.mjs', import.meta.url), 'utf8');
    expect(config).toMatch(/checkOrigin:\s*true/);
  });
}

function dataCases(): void {
  it('SAP Password changed: «Contraseña cambiada», otra cookie `cuenta` y /cuenta sigue abierta', async () => {
    const seen = await postData({ accion: 'clave', actual: 'vieja1234', nueva: 'nueva12345' });
    expect(visibleText(await seen.text())).toContain('Contraseña cambiada');
    expect(seen.cookie('cuenta')?.value).toBe('nueva');
    const [put] = callsTo(seen.api, 'PUT', '/customer/me/password');
    expect(put?.body).toEqual({ currentPassword: 'vieja1234', newPassword: 'nueva12345' });
    const home = await open(Inicio, '/cuenta', { cookies: { cuenta: 'nueva' } });
    expect(home.response.status).toBe(200);
  });
}

function invalidCases(): void {
  it('SAP Invalid data on My data: el 422 de phone va junto al WhatsApp y el nombre se conserva', async () => {
    const accountReplies = {
      'PATCH /customer/me': {
        status: 422,
        body: { issues: [{ field: 'phone', message: 'Ese WhatsApp no es válido' }] },
      },
    };
    const seen = await postData(
      { accion: 'datos', nombre: 'Ana María', whatsapp: '7123 4567' },
      { world: { account: account(), accountReplies } }
    );
    const html = await seen.text();
    expect(html).toContain('Ese WhatsApp no es válido');
    expect(html).toContain('value="Ana María"');
  });

  it('guardar los datos muestra «Datos guardados»', async () => {
    const seen = await postData({ accion: 'datos', nombre: 'Ana', whatsapp: '7123 4567' });
    expect(visibleText(await seen.text())).toContain('Datos guardados');
  });
}

function passwordFormCases(): void {
  it('SAP Google account has no password form', async () => {
    const world = { account: account({ hasPassword: false, hasGoogle: true }) };
    const html = await (await open(Datos, '/cuenta/datos', { world })).text();
    expect(html).not.toContain('name="actual"');
    expect(visibleText(html)).not.toContain('Cambiar contraseña');
  });

  it('una cuenta con contraseña ve el formulario de contraseña', async () => {
    const html = await (await open(Datos, '/cuenta/datos')).text();
    expect(html).toContain('name="actual"');
    expect(html).toContain('autocomplete="new-password"');
  });

  it('SAP Validated WhatsApp warning: dice junto al campo que cambiarlo quita la validación', async () => {
    const world = { account: account({ phoneValidated: true }) };
    const html = await (await open(Datos, '/cuenta/datos', { world })).text();
    expect(visibleText(html)).toContain('se quita la validación');
  });
}

function failureCases(): void {
  it('SAP API down on an account page: avisa, ofrece Reintentar y la cookie sigue', async () => {
    const accountReplies = { 'GET /customer/me': { status: 0 } };
    const seen = await open(Datos, '/cuenta/datos', {
      world: { account: account(), accountReplies },
    });
    const text = visibleText(await seen.text());
    expect(text).toContain('No pudimos abrir tu cuenta. Intenta en unos minutos');
    expect(text).toContain('Reintentar');
    expect(seen.cookie('cuenta')).toBeUndefined();
  });

  it('SAP Session rejected: 401 borra `cuenta` y lleva a entrar con el aviso', async () => {
    const seen = await open(Datos, '/cuenta/datos', { world: { account: null } });
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/cuenta/entrar?volver=/cuenta/datos&aviso=sesion-vencida');
    expect(deleted(seen.cookie('cuenta')?.flags)).toBe(true);
  });
}

describe('inicio de la cuenta, mis datos y salir', () => {
  homeCases();
  signOutCases();
  everywhereCases();
  everywhereNoCookieCases();
  everywhereFailureCases();
  everywhereOtherCases();
  everywhereCardCases();
  everywhereNoticeCases();
  sharedCases();
  getCases();
  dataCases();
  invalidCases();
  passwordFormCases();
  failureCases();
});

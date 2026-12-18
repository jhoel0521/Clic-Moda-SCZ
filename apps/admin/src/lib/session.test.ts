import { expect, it, vi } from 'vitest';
import {
  can,
  clearSession,
  COOKIE_MAX_AGE_SECONDS,
  encodeSession,
  readSession,
  safeNext,
  saveSession,
  SESSION_COOKIE,
  type Session,
} from './session';

const session = (roles: Session['user']['roles'], renewedAt = Date.now()): Session => ({
  token: 'jwt',
  user: { id: 'u1', email: 'a@b.c', name: 'Ana', roles },
  renewedAt,
});

it('lectura de la cookie de sesión — devuelve la sesión, sea cual sea la hora en que se escribió', () => {
  const value = session(['GERENTE']);

  expect(readSession(encodeSession(value))?.user.email).toBe('a@b.c');
  expect(readSession(encodeSession(session(['GERENTE'], 1)))?.renewedAt).toBe(1);
});

it('lectura de la cookie de sesión — una cookie del formato viejo se lee sin error, escrita en 0', () => {
  const old = encodeURIComponent(JSON.stringify({ token: 'jwt', user: session(['GERENTE']).user, expiresAt: 1 }));

  expect(readSession(old)).toEqual({ token: 'jwt', user: session(['GERENTE']).user, renewedAt: 0 });
});

it('lectura de la cookie de sesión — rechaza una cookie mal formada o ausente', () => {
  expect(readSession('no-es-json')).toBeNull();
  expect(readSession(encodeURIComponent('{"token":1}'))).toBeNull();
  expect(readSession(undefined)).toBeNull();
});

it('cookie de sesión — se guarda httpOnly, 400 días, y se borra en toda la ruta', () => {
  const jar = { set: vi.fn(), delete: vi.fn() };

  saveSession(jar, session(['GERENTE']));
  clearSession(jar);

  expect(COOKIE_MAX_AGE_SECONDS).toBe(34_560_000);
  expect(jar.set).toHaveBeenCalledWith(
    SESSION_COOKIE,
    expect.any(String),
    expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/', maxAge: COOKIE_MAX_AGE_SECONDS })
  );
  expect(jar.delete).toHaveBeenCalledWith(SESSION_COOKIE, { path: '/' });
});

it('permisos por rol — el Gerente modifica catálogo y stock', () => {
  expect([can(session(['GERENTE']), 'catalog:write'), can(session(['GERENTE']), 'stock:write')]).toEqual([true, true]);
});

it('permisos por rol — Despacho solo modifica el stock y Atención solo consulta', () => {
  expect([can(session(['DESPACHO']), 'catalog:write'), can(session(['DESPACHO']), 'stock:write')]).toEqual([
    false,
    true,
  ]);
  expect(can(session(['ATENCION']), 'stock:write')).toBe(false);
  expect(can(null, 'stock:write')).toBe(false);
});

it('permisos por rol — Atención opera pedidos y Despacho no', () => {
  expect(can(session(['ATENCION']), 'orders:write')).toBe(true);
  expect(can(session(['GERENTE']), 'orders:write')).toBe(true);
  expect(can(session(['DESPACHO']), 'orders:write')).toBe(false);
  expect(can(session(['ATENCION']), 'catalog:write')).toBe(false);
  expect(can(null, 'orders:write')).toBe(false);
});

it('permisos por rol — Gerente y Atención manejan cuentas; solo el Gerente las borra', () => {
  for (const role of ['GERENTE', 'ATENCION'] as const) expect(can(session([role]), 'accounts:manage')).toBe(true);
  expect(can(session(['DESPACHO']), 'accounts:manage')).toBe(false);
  expect(can(session(['GERENTE']), 'accounts:delete')).toBe(true);
  expect(can(session(['ATENCION']), 'accounts:delete')).toBe(false);
  expect(can(session(['DESPACHO']), 'accounts:delete')).toBe(false);
  expect(can(null, 'accounts:manage')).toBe(false);
});

// Lo que filtra el menú de AdminLayout: «Cuentas» pide accounts:manage.
it('ACA Manager and Attention see Accounts / ACA Dispatch does not see Accounts — filtro del menú', () => {
  const sees = (role: Session['user']['roles'][number]) => can(session([role]), 'accounts:manage');
  expect([sees('GERENTE'), sees('ATENCION'), sees('DESPACHO')]).toEqual([true, true, false]);
});

it('destino tras iniciar sesión — solo acepta rutas internas', () => {
  expect(safeNext('/productos')).toBe('/productos');
  expect(safeNext('//malo.com')).toBe('/');
  expect(safeNext('https://malo.com')).toBe('/');
  expect(safeNext(null)).toBe('/');
});

it('permisos de chats — el simulador es del Gerente; trabajar chats y el interruptor, de Gerente y Atención', () => {
  const grants = (permission: 'chats:simulate' | 'chats:work' | 'agent:switch') =>
    (['GERENTE', 'ATENCION', 'DESPACHO'] as const).map((role) => can(session([role]), permission));

  expect(grants('chats:simulate')).toEqual([true, false, false]);
  expect(grants('chats:work')).toEqual([true, true, false]);
  expect(grants('agent:switch')).toEqual([true, true, false]);
  expect(can(null, 'chats:simulate')).toBe(false);
});

it('AT Attention opens the screen — «texts:edit» es solo del Gerente y «chats:work» abre Casos y Clientas', () => {
  const grants = (permission: 'texts:edit' | 'chats:work') =>
    (['GERENTE', 'ATENCION', 'DESPACHO'] as const).map((role) => can(session([role]), permission));

  expect(grants('texts:edit')).toEqual([true, false, false]);
  expect(grants('chats:work')).toEqual([true, true, false]);
  expect(can(null, 'texts:edit')).toBe(false);
});

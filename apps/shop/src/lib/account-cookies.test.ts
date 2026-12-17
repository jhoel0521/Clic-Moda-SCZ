import { describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_MAX_AGE,
  apiCookieHeader,
  applyShopCookies,
  clearSignedInCookies,
  renewAccountCookie,
  renewsAccountCookie,
  shopCookiesFrom,
} from './account-cookies';

function copyCases(): void {
  it('copia la sesión de la API a `cuenta` con 400 días, aunque la API diga 30', () => {
    const [cookie] = shopCookiesFrom(
      ['clic_customer_sid=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax'],
      { secure: false }
    );
    expect(cookie).toEqual({
      name: 'cuenta',
      value: 'abc',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure: false, maxAge: 34_560_000 },
    });
  });

  it('`cuenta_google` conserva la duración de la API', () => {
    const [cookie] = shopCookiesFrom(['oidc_tx=def; Max-Age=600'], { secure: false });
    expect(cookie?.options.maxAge).toBe(600);
  });

  it('`secure` sigue la opción', () => {
    const [cookie] = shopCookiesFrom(['clic_customer_sid=abc; Max-Age=60'], { secure: true });
    expect(cookie?.options.secure).toBe(true);
  });
}

function deleteCases(): void {
  it('Max-Age=0 borra', () => {
    const [cookie] = shopCookiesFrom(['clic_customer_sid=; Max-Age=0; Path=/'], { secure: false });
    expect(cookie?.options.maxAge).toBe(0);
    const jar = { set: vi.fn(), delete: vi.fn() };
    applyShopCookies(jar, cookie ? [cookie] : []);
    expect(jar.delete).toHaveBeenCalledWith('cuenta', { path: '/' });
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('oidc_tx pasa a cuenta_google y una desconocida se ignora', () => {
    const list = shopCookiesFrom(['oidc_tx=def; Max-Age=600', 'otra=1; Max-Age=5'], {
      secure: false,
    });
    expect(list.map((cookie) => cookie.name)).toEqual(['cuenta_google']);
  });
}

describe('apiCookieHeader', () => {
  it('arma la cabecera con las cookies que hay', () => {
    expect(apiCookieHeader({ session: 'abc', oidc: 'def' })).toBe(
      'clic_customer_sid=abc; oidc_tx=def'
    );
    expect(apiCookieHeader({ session: 'abc', oidc: null })).toBe('clic_customer_sid=abc');
    expect(apiCookieHeader({ session: null, oidc: null })).toBe('');
  });
});

describe('applyShopCookies', () => {
  it('guarda con las opciones', () => {
    const jar = { set: vi.fn(), delete: vi.fn() };
    const cookies = shopCookiesFrom(['clic_customer_sid=abc; Max-Age=10'], { secure: false });
    applyShopCookies(jar, cookies);
    expect(jar.set).toHaveBeenCalledWith('cuenta', 'abc', cookies[0]?.options);
  });
});

describe('shopCookiesFrom', () => {
  copyCases();
  deleteCases();
});

function renewalCases(): void {
  it('renuevan /cuenta y lo que cuelga de ella, /carrito, /pedido/<id> y /p/<slug>, con o sin barra', () => {
    for (const path of ['/cuenta', '/cuenta/', '/cuenta/pedidos', '/carrito', '/carrito/']) {
      expect(renewsAccountCookie(path), path).toBe(true);
    }
    for (const path of ['/pedido/7K3M9QX2AB', '/pedido/7K3M9QX2AB/', '/p/sandalia-mia']) {
      expect(renewsAccountCookie(path), path).toBe(true);
    }
  });

  it('no renuevan la portada, el catálogo, /cuentas ni el aviso en vivo', () => {
    for (const path of [
      '/',
      '/catalogo',
      '/cuentas',
      '/pedido/7K3M9QX2AB/vivo',
      '/m/a/card-1.webp',
    ]) {
      expect(renewsAccountCookie(path), path).toBe(false);
    }
  });
}

function renewCookieCases(): void {
  it('renueva `cuenta` con 400 días y el mismo valor, sin codificarlo otra vez', () => {
    const jar = { get: vi.fn(() => ({ value: 'a b/c+d' })), set: vi.fn() };
    renewAccountCookie(jar, { secure: true });
    expect(jar.set).toHaveBeenCalledWith('cuenta', 'a b/c+d', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: true,
      maxAge: ACCOUNT_MAX_AGE,
    });
  });
}

function noRenewalCases(): void {
  it('sin cookie no hace nada', () => {
    const jar = { get: vi.fn(() => undefined), set: vi.fn() };
    renewAccountCookie(jar, { secure: false });
    expect(jar.set).not.toHaveBeenCalled();
  });

  it('clearSignedInCookies borra cuenta, carrito y ultimo_pedido, y deja cuenta_google', () => {
    const jar = { delete: vi.fn() };
    clearSignedInCookies(jar);
    expect(jar.delete.mock.calls.map(([name]) => name)).toEqual([
      'cuenta',
      'carrito',
      'ultimo_pedido',
    ]);
  });
}

describe('renovación de la cookie de sesión', () => {
  renewalCases();
  renewCookieCases();
  noRenewalCases();
});

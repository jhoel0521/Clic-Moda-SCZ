import { describe, expect, it, vi } from 'vitest';
import { apiCookieHeader, applyShopCookies, shopCookiesFrom } from './account-cookies';

function copyCases(): void {
  it('copia la sesión de la API a `cuenta` con la misma duración', () => {
    const [cookie] = shopCookiesFrom(
      ['clic_customer_sid=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax'],
      { secure: false }
    );
    expect(cookie).toEqual({
      name: 'cuenta',
      value: 'abc',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure: false, maxAge: 2592000 },
    });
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

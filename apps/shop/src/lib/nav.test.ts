import { describe, expect, it } from 'vitest';
import { NAV_LINKS, cartLabel, isActive } from './nav';

describe('isActive', () => {
  it('el inicio solo está activo en "/"', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/catalogo', '/')).toBe(false);
  });

  it('el detalle de un producto cuenta como catálogo', () => {
    expect(isActive('/p/bota-andes', '/catalogo')).toBe(true);
    expect(isActive('/p/bota-andes', '/contacto')).toBe(false);
  });

  it('una página activa solo en su ruta', () => {
    expect(isActive('/contacto', '/contacto')).toBe(true);
    expect(isActive('/contacto-falso', '/contacto')).toBe(false);
  });
});

describe('carrito en la navegación', () => {
  it('/carrito y /pedido/… marcan Carrito', () => {
    expect(isActive('/carrito', '/carrito')).toBe(true);
    expect(isActive('/pedido/abc', '/carrito')).toBe(true);
    expect(isActive('/catalogo', '/carrito')).toBe(false);
  });

  it('el enlace está entre Catálogo y Contacto', () => {
    expect(NAV_LINKS.map((link) => link.href)).toEqual(['/', '/catalogo', '/carrito', '/contacto']);
    expect(NAV_LINKS[2]).toEqual({ label: 'Carrito', href: '/carrito', icon: 'bag' });
  });

  it('el nombre accesible usa singular con 1 par', () => {
    expect(cartLabel(1)).toBe('Carrito, 1 par');
    expect(cartLabel(2)).toBe('Carrito, 2 pares');
    expect(cartLabel(0)).toBe('Carrito, 0 pares');
  });
});

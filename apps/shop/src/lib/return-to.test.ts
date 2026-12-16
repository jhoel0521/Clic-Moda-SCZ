import { describe, expect, it } from 'vitest';
import { safeReturn, withReturn } from './return-to';

describe('safeReturn', () => {
  it('SAP Back to the product: una ruta propia vale', () => {
    expect(safeReturn('/p/x')).toBe('/p/x');
    expect(safeReturn('/carrito?aviso=carrito-fuera')).toBe('/carrito?aviso=carrito-fuera');
  });

  it('SAP Foreign destination: lo que sale de la tienda va a /cuenta', () => {
    for (const raw of ['//x', '/\\x', '/p\\x', 'https://x', 'javascript:x', '']) {
      expect(safeReturn(raw)).toBe('/cuenta');
    }
  });

  it('SAP Hidden characters in the destination: /%09/x decodificado', () => {
    expect(safeReturn(decodeURIComponent('/%09/x'))).toBe('/cuenta');
    expect(safeReturn('/p x')).toBe('/cuenta');
    expect(safeReturn('/p\nx')).toBe('/cuenta');
  });

  it('sin valor va a /cuenta', () => {
    expect(safeReturn(null)).toBe('/cuenta');
    expect(safeReturn(undefined)).toBe('/cuenta');
  });
});

describe('withReturn', () => {
  it('deja las barras a la vista y codifica el resto', () => {
    expect(withReturn('/cuenta/entrar', '/cuenta/pedidos')).toBe(
      '/cuenta/entrar?volver=/cuenta/pedidos'
    );
    expect(withReturn('/cuenta/perfil', '/carrito?a=1&b=2')).toBe(
      '/cuenta/perfil?volver=/carrito%3Fa%3D1%26b%3D2'
    );
  });
});

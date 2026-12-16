import { colorFamily, colorKeyOf } from './color-family.js';

describe('colorFamily', () => {
  it('un color base es su propia familia, sin importar mayúsculas ni espacios de más', () => {
    expect(colorFamily('  NEGRO ')).toEqual({ key: 'negro', name: 'Negro' });
    expect(colorFamily('negro')).toEqual(colorFamily('Negro'));
  });

  it('un color compuesto cae en la familia de su primera palabra', () => {
    expect(colorFamily('negro charol')?.key).toBe('negro');
    expect(colorFamily('Azul   Marino')).toEqual({ key: 'azul', name: 'Azul' });
  });

  it('conserva la tilde en el nombre y no la lleva en la clave', () => {
    expect(colorFamily('café chocolate')).toEqual({ key: 'cafe', name: 'Café' });
    expect(colorFamily('CAFE')).toEqual({ key: 'cafe', name: 'Café' });
    expect(colorFamily('marrón oscuro')).toEqual({ key: 'marron', name: 'Marrón' });
  });
});

describe('colorFamily: sin familia y claves', () => {
  it('si no empieza con un color base, la familia es el texto completo', () => {
    expect(colorFamily('animal print')).toEqual({ key: 'animal-print', name: 'Animal print' });
    expect(colorFamily('Multicolor')).toEqual({ key: 'multicolor', name: 'Multicolor' });
  });

  it('sin color no hay familia', () => {
    expect([colorFamily(null), colorFamily(undefined), colorFamily('  ')]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('la clave pedida en la URL se normaliza igual', () => {
    expect(colorKeyOf('Café')).toBe('cafe');
    expect(colorKeyOf(' animal print ')).toBe('animal-print');
  });
});

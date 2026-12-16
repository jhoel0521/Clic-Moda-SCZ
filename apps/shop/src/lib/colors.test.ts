import { describe, expect, it } from 'vitest';
import { colorHex, initialOf, isPattern } from './colors';

// Las familias de color de la API (services/api color-family.ts): todas deben tener muestra.
const FAMILIES = [
  ...['negro', 'blanco', 'hueso', 'beige', 'nude', 'arena', 'caqui', 'camel', 'café', 'marrón'],
  ...['vino', 'rojo', 'rosa', 'rosado', 'fucsia', 'naranja', 'amarillo', 'mostaza', 'verde'],
  ...['celeste', 'azul', 'morado', 'lila', 'gris', 'plateado', 'dorado', 'cobre', 'crema'],
  ...['turquesa', 'violeta', 'guinda', 'coral', 'bronce', 'salmón', 'durazno', 'champagne'],
];
const WITH_SUFFIX = ['hueso charol', 'negro charol', 'vino charol', 'café chocolate'];

describe('colorHex', () => {
  it('reconoce nombres sin importar mayúsculas ni tildes', () => {
    expect(colorHex('Coñac')).toBe(colorHex('conac'));
    expect(colorHex('CAFÉ OSCURO')).toBe('#3e2a20');
  });

  it('usa el texto completo y después la primera palabra', () => {
    expect(colorHex('café chocolate')).toBe('#4a2c1d');
    expect(colorHex('Café')).toBe('#6f4e37');
    expect(colorHex('negro charol')).toBe(colorHex('negro'));
    expect(colorHex('Verde agua')).toBe(colorHex('verde'));
  });

  it('un color de verdad desconocido no tiene tono (se pinta neutro con su inicial)', () => {
    expect(colorHex('Zafiro raro')).toBeNull();
    expect(initialOf('zafiro raro')).toBe('Z');
  });
});

describe('cobertura de colores', () => {
  it.each(FAMILIES)('la familia %s tiene muestra', (name) => {
    expect(colorHex(name)).not.toBeNull();
  });

  it.each(WITH_SUFFIX)('«%s» tiene muestra', (name) => {
    expect(colorHex(name)).not.toBeNull();
  });
});

describe('isPattern', () => {
  it('los estampados no son un tono liso', () => {
    expect(isPattern('Floral')).toBe(true);
    expect(isPattern('animal print')).toBe(true);
    expect(isPattern('Negro')).toBe(false);
  });
});

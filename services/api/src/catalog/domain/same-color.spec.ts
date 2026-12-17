import { sameColor } from './same-color.js';

describe('sameColor', () => {
  it('no distingue mayúsculas ni espacios al borde', () => {
    expect(sameColor('Beige', 'beige')).toBe(true);
    expect(sameColor('beige ', ' BEIGE')).toBe(true);
  });

  it('las tildes cuentan', () => {
    expect(sameColor('Café', 'Cafe')).toBe(false);
    expect(sameColor('Café', 'café')).toBe(true);
  });

  it('dos nulos no son el mismo color, ni un nulo y un color', () => {
    expect(sameColor(null, null)).toBe(false);
    expect(sameColor(null, 'Negro')).toBe(false);
    expect(sameColor('Negro', null)).toBe(false);
  });

  it('un espacio dentro del texto sí distingue', () => {
    expect(sameColor('Negro charol', 'Negrocharol')).toBe(false);
  });
});

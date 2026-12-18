import { describe, expect, it } from 'vitest';
import { indexForColor, positionText, scrollBehaviorFor } from './gallery';

const COLORS = ['Negro', null, 'Beige', 'Beige'];

describe('gallery: foto de un color', () => {
  it('SCP Choose another color: va a la primera foto de ese color, sin distinguir mayúsculas', () => {
    expect(indexForColor(COLORS, 'beige')).toBe(2);
    expect(indexForColor(COLORS, ' Negro ')).toBe(0);
  });

  it('SCP Color without a photo: no hay a dónde ir y la galería no se mueve', () => {
    expect(indexForColor(COLORS, 'Rojo')).toBe(-1);
    expect(indexForColor(['Negro', null], 'Vino')).toBe(-1);
  });
});

describe('gallery: texto de la posición', () => {
  it('nombra el color en minúsculas si lo tiene', () => {
    expect(positionText(2, 5, 'Beige')).toBe('Foto 2 de 5, beige');
  });

  it('sin color dice solo la posición', () => {
    expect(positionText(1, 4, null)).toBe('Foto 1 de 4');
  });
});

describe('gallery: movimiento', () => {
  it('SCP Reduced motion: con menos movimiento el paso es inmediato', () => {
    expect(scrollBehaviorFor(true)).toBe('instant');
    expect(scrollBehaviorFor(false)).toBe('smooth');
  });
});

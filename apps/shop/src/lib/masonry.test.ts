import { describe, expect, it } from 'vitest';
import { shapeAt, toBlocks } from './masonry';

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe('toBlocks', () => {
  it('10 elementos dan bloques de 4, 4 y 2, en el mismo orden', () => {
    const blocks = toBlocks(range(10));

    expect(blocks.map((block) => block.length)).toEqual([4, 4, 2]);
    expect(blocks.flat()).toEqual(range(10));
  });

  it('0 elementos dan una lista vacía', () => {
    expect(toBlocks([])).toEqual([]);
  });

  it('un múltiplo de 4 no deja un bloque vacío al final', () => {
    expect(toBlocks(range(24))).toHaveLength(6);
    expect(toBlocks(range(1))).toEqual([[0]]);
  });
});

describe('shapeAt', () => {
  it('la primera y la cuarta son altas; la segunda y la tercera, bajas', () => {
    expect([0, 1, 2, 3].map(shapeAt)).toEqual(['tall', 'short', 'short', 'tall']);
  });

  it('el patrón se repite en cada bloque', () => {
    expect([4, 5, 6, 7].map(shapeAt)).toEqual(['tall', 'short', 'short', 'tall']);
  });
});

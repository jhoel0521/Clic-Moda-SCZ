import { describe, expect, it } from 'vitest';
import { moveIndex, typeaheadIndex } from './select';

describe('moveIndex', () => {
  it('avanza y retrocede sin salirse de la lista', () => {
    expect(moveIndex('ArrowDown', 0, 3)).toBe(1);
    expect(moveIndex('ArrowDown', 2, 3)).toBe(2);
    expect(moveIndex('ArrowUp', 0, 3)).toBe(0);
    expect(moveIndex('ArrowUp', 2, 3)).toBe(1);
  });

  it('salta al inicio, al final y de diez en diez', () => {
    expect(moveIndex('Home', 5, 20)).toBe(0);
    expect(moveIndex('End', 5, 20)).toBe(19);
    expect(moveIndex('PageDown', 5, 20)).toBe(15);
    expect(moveIndex('PageUp', 5, 20)).toBe(0);
  });

  it('ignora otras teclas y las listas vacías', () => {
    expect(moveIndex('a', 0, 3)).toBeNull();
    expect(moveIndex('ArrowDown', 0, 0)).toBeNull();
  });
});

describe('typeaheadIndex', () => {
  const labels = ['Todas', 'Botas', 'Botines', 'Sandalias'];

  it('con una letra repetida recorre las que empiezan igual', () => {
    expect(typeaheadIndex(labels, 'b', 0)).toBe(1);
    expect(typeaheadIndex(labels, 'b', 1)).toBe(2);
    expect(typeaheadIndex(labels, 'b', 2)).toBe(1);
  });

  it('con varias letras busca desde la opción activa', () => {
    expect(typeaheadIndex(labels, 'boti', 1)).toBe(2);
    expect(typeaheadIndex(labels, 'zz', 1)).toBe(-1);
  });
});

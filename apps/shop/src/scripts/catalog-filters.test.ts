import { describe, expect, it } from 'vitest';
import { buildQuery } from './catalog-filters';

describe('buildQuery', () => {
  it('repite la clave de cada casilla marcada y conserva búsqueda y orden', () => {
    const checked: [string, string][] = [
      ['talla', '36'],
      ['talla', '37'],
      ['color', 'negro'],
    ];
    expect(buildQuery(checked, 'andes', 'precio-asc')).toBe(
      '?talla=36&talla=37&color=negro&q=andes&orden=precio-asc'
    );
  });
});

describe('buildQuery sin filtros', () => {
  it('sin nada marcado no agrega parámetros, y descarta campos ajenos a los filtros', () => {
    expect(buildQuery([], null, '')).toBe('');
    expect(
      buildQuery(
        [
          ['q', 'x'],
          ['orden', 'y'],
          ['talla', ''],
        ],
        null,
        ''
      )
    ).toBe('');
  });
});

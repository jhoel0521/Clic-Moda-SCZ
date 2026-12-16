import { NO_CRITERIA } from './catalog-criteria.js';
import { computeFilters, type FacetRow } from './catalog-facets.js';

const row = (productId: string, over: Partial<FacetRow> = {}): FacetRow => ({
  ...{ productId, categorySlug: 'sandalias', categoryName: 'Sandalias', size: '36' },
  ...{ color: 'negro', priceCents: 10000, available: 1, textMatch: true },
  ...over,
});

describe('computeFilters', () => {
  it('cuenta modelos y no variantes', () => {
    const rows = [row('a', { size: '36' }), row('a', { size: '36', color: 'rojo' }), row('b')];

    const filters = computeFilters(rows, NO_CRITERIA);

    expect(filters.total).toBe(2);
    expect(filters.sizes).toEqual([{ size: '36', count: 2 }]);
  });

  it('el propio grupo no se filtra pero los demás sí, en la misma variante', () => {
    const rows = [
      row('a', { size: '36', color: 'negro' }),
      row('a', { size: '37', color: 'rojo' }),
      row('b', { size: '37', color: 'negro' }),
    ];

    const filters = computeFilters(rows, { ...NO_CRITERIA, sizes: ['37'], colorKeys: ['negro'] });

    expect(filters.total).toBe(1);
    expect(filters.sizes.map((o) => [o.size, o.count])).toEqual([
      ['36', 1],
      ['37', 1],
    ]);
    expect(filters.colors.map((o) => [o.key, o.count])).toEqual([
      ['negro', 1],
      ['rojo', 1],
    ]);
  });
});

describe('computeFilters: orden y texto', () => {
  it('ordena tallas por número y colores por cantidad total y luego nombre', () => {
    const rows = [
      row('a', { size: '10', color: 'rojo' }),
      row('b', { size: '9', color: 'azul' }),
      row('c', { size: '9', color: 'negro' }),
      row('d', { size: '9', color: 'negro charol' }),
    ];

    const filters = computeFilters(rows, { ...NO_CRITERIA, colorKeys: ['rojo'] });

    expect(filters.sizes.map((o) => o.size)).toEqual(['9', '10']);
    expect(filters.colors.map((o) => o.key)).toEqual(['negro', 'azul', 'rojo']);
  });

  it('el texto sin coincidencia deja todo en 0 pero conserva las opciones', () => {
    const filters = computeFilters([row('a', { textMatch: false })], NO_CRITERIA);

    expect([filters.total, filters.sizes[0]?.count, filters.availableCount]).toEqual([0, 0, 0]);
  });
});

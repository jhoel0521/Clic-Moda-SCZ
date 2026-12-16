import { describe, expect, it } from 'vitest';
import type { Filters } from './catalog';
import {
  activeChips,
  activeCount,
  CATALOG_PAGE_SIZE,
  catalogChunkHref,
  catalogHref,
  clearedFilters,
  hasMultipleValues,
  parseCatalogState,
  priceLabel,
  toFilterParams,
  toListParams,
  totalPages,
  withFilter,
} from './catalog-url';

const parse = (query: string) => parseCatalogState(new URLSearchParams(query));
const FILTERS: Filters = {
  total: 5,
  categories: [{ name: 'Botas', slug: 'botas', count: 3 }],
  sizes: [{ size: '38', count: 2 }],
  colors: [{ key: 'negro', name: 'Negro', count: 4 }],
  prices: [{ min: 100, max: 130, count: 5 }],
  availableCount: 5,
};
const EMPTY = {
  categories: [],
  sizes: [],
  colors: [],
  prices: [],
  q: null,
  available: false,
  sort: 'new',
  page: 1,
};

describe('parseCatalogState', () => {
  it('sin parámetros da el estado por omisión', () => {
    expect(parse('')).toEqual(EMPTY);
  });

  it('lee los filtros en español, con la clave repetida para varias opciones', () => {
    expect(
      parse(
        'categoria=botas&talla=36&talla=37&color=negro&precio=100-130&q=andes&disponibles=1&orden=precio-desc&pagina=3'
      )
    ).toEqual({
      categories: ['botas'],
      sizes: ['36', '37'],
      colors: ['negro'],
      prices: ['100-130'],
      q: 'andes',
      available: true,
      sort: 'price_desc',
      page: 3,
    });
  });
});

describe('parseCatalogState (enlaces viejos)', () => {
  it('un enlace viejo, con un solo valor por clave, sigue funcionando', () => {
    expect(parse('categoria=botas&talla=38')).toMatchObject({
      categories: ['botas'],
      sizes: ['38'],
    });
  });
});

describe('parseCatalogState (valores inválidos)', () => {
  it('ignora valores inválidos, repetidos o vacíos y precios que no son un rango', () => {
    expect(
      parse('orden=raro&pagina=-4&q=%20%20&talla=&talla=36&talla=36&precio=barato')
    ).toMatchObject({
      sort: 'new',
      page: 1,
      q: null,
      sizes: ['36'],
      prices: [],
    });
    expect(parse('pagina=abc').page).toBe(1);
  });

  it('acota el largo del texto y la cantidad de valores por grupo', () => {
    expect(parse(`q=${'x'.repeat(500)}`).q).toHaveLength(100);
    const many = Array.from({ length: 40 }, (_, i) => `talla=${String(i)}`).join('&');
    expect(parse(many).sizes).toHaveLength(20);
  });
});

describe('catalogHref', () => {
  it('escribe solo lo que no es por omisión, en orden fijo y con las claves repetidas', () => {
    expect(catalogHref(parse(''))).toBe('/catalogo');
    expect(
      catalogHref(parse('pagina=2&orden=precio-asc&talla=37&talla=36&color=negro&categoria=botas'))
    ).toBe('/catalogo?categoria=botas&talla=36&talla=37&color=negro&orden=precio-asc&pagina=2');
  });

  it('ida y vuelta: parsear lo que se escribió da el mismo estado', () => {
    const state = parse(
      'categoria=botas&talla=36&talla=38&precio=100-130&q=andes&disponibles=1&orden=precio-asc&pagina=2'
    );

    expect(parse(catalogHref(state).split('?')[1] ?? '')).toEqual(state);
  });
});

describe('withFilter, toListParams y ayudas', () => {
  it('cambiar un filtro vuelve a la página 1; cambiar la página no toca los filtros', () => {
    const state = parse('categoria=botas&pagina=3');

    expect(withFilter(state, { sizes: ['38'] }).page).toBe(1);
    expect(withFilter(state, { page: 4 })).toMatchObject({ page: 4, categories: ['botas'] });
  });

  it('traduce al lenguaje de la API', () => {
    expect(
      toListParams(parse('categoria=botas&talla=36&talla=37&orden=precio-asc&disponibles=1'))
    ).toEqual({
      page: 1,
      pageSize: 24,
      category: ['botas'],
      size: ['36', '37'],
      color: [],
      price: [],
      q: undefined,
      available: true,
      sort: 'price_asc',
    });
    expect(toFilterParams(parse('q=a'))).toMatchObject({ q: 'a', available: false });
  });
});

describe('withFilter, toListParams y ayudas (conteo)', () => {
  it('cuenta las opciones marcadas y quita los filtros dejando búsqueda y orden', () => {
    const state = parse(
      'categoria=botas&talla=36&talla=37&disponibles=1&q=a&orden=precio-asc&pagina=2'
    );

    expect(activeCount(state)).toBe(4);
    expect(catalogHref(clearedFilters(state))).toBe('/catalogo?q=a&orden=precio-asc');
  });
});

describe('withFilter, toListParams y ayudas (indexado y precio)', () => {
  it('una página con más de un valor en un grupo no se indexa', () => {
    expect(hasMultipleValues(parse('talla=36'))).toBe(false);
    expect(hasMultipleValues(parse('talla=36&categoria=botas'))).toBe(false);
    expect(hasMultipleValues(parse('talla=36&talla=37'))).toBe(true);
  });

  it('el precio dice «Bs 100» si coincide y «Bs 100 a 130» si no', () => {
    expect(priceLabel(100, 100)).toBe('Bs 100');
    expect(priceLabel(100, 130)).toBe('Bs 100 a 130');
  });
});

describe('catalogChunkHref y CATALOG_PAGE_SIZE', () => {
  it('conserva los filtros y la página, con la ruta del fragmento', () => {
    const state = parse('categoria=botas&talla=38&orden=precio-asc&pagina=2');

    expect(catalogChunkHref(state)).toBe(
      '/catalogo/mas?categoria=botas&talla=38&orden=precio-asc&pagina=2'
    );
    expect(catalogChunkHref(parse(''))).toBe('/catalogo/mas');
  });

  it('SCP Page size: cada página trae 24 modelos', () => {
    expect(CATALOG_PAGE_SIZE).toBe(24);
  });
});

describe('chips y páginas', () => {
  it('cada opción marcada es un chip cuyo enlace la quita y vuelve a la página 1', () => {
    const chips = activeChips(
      parse('categoria=botas&talla=38&talla=39&color=negro&precio=100-130&pagina=2'),
      FILTERS
    );

    expect(chips.map((chip) => chip.label)).toEqual([
      'Botas',
      'Talla 38',
      'Talla 39',
      'Negro',
      'Bs 100 a 130',
    ]);
    expect(chips[1]?.href).toBe('/catalogo?categoria=botas&talla=39&color=negro&precio=100-130');
  });

  it('sin filtros no hay chips', () => {
    expect(activeChips(parse(''), FILTERS)).toEqual([]);
  });
});

describe('chips y páginas (páginas)', () => {
  it('calcula las páginas, mínimo 1', () => {
    expect([
      totalPages(0, 12),
      totalPages(12, 12),
      totalPages(13, 12),
      totalPages(100, 48),
    ]).toEqual([1, 1, 2, 3]);
  });
});

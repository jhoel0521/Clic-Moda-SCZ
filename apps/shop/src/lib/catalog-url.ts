import type { FilterParams, Filters, ListParams } from './catalog';

// Filtros del catálogo en la URL de la tienda (en español, para que el enlace se entienda y se comparta). Cada grupo
// repite su clave: ?categoria=botas&talla=36&talla=37&color=negro&precio=100-130&q=andes&disponibles=1&orden=precio-asc&pagina=2
// Los enlaces viejos, con un solo valor por clave, siguen funcionando.
export interface CatalogState {
  categories: string[];
  sizes: string[];
  /** Clave del color. */
  colors: string[];
  /** Rangos `<min>-<max>` en bolivianos. */
  prices: string[];
  q: string | null;
  available: boolean;
  sort: 'new' | 'price_asc' | 'price_desc';
  page: number;
}

/** Las claves de la URL de cada grupo con varias opciones, en el orden en que se escriben. */
export const GROUP_KEYS = {
  categories: 'categoria',
  sizes: 'talla',
  colors: 'color',
  prices: 'precio',
} as const;
export type GroupName = keyof typeof GROUP_KEYS;
const GROUP_NAMES = Object.keys(GROUP_KEYS) as GroupName[];
const MAX_VALUES = 20;
const MAX_LENGTH: Record<GroupName, number> = { categories: 80, sizes: 20, colors: 40, prices: 20 };
const PRICE_RANGE = /^\d{1,7}-\d{1,7}$/;

// Cuántos modelos trae cada página del catálogo (6 bloques de 4).
export const CATALOG_PAGE_SIZE = 24;

const SORT_FROM_URL = { 'precio-asc': 'price_asc', 'precio-desc': 'price_desc' } as const;
const SORT_TO_URL = { price_asc: 'precio-asc', price_desc: 'precio-desc' } as const;

export const SORT_LABELS = {
  new: 'Novedades',
  price_asc: 'Precio: menor a mayor',
  price_desc: 'Precio: mayor a menor',
} as const;

const clean = (value: string | null, max: number): string | null => {
  const text = value?.trim().slice(0, max) ?? '';
  return text || null;
};

// Los valores de un grupo: sin vacíos ni repetidos, con tope, y los precios solo si son un rango válido.
function valuesOf(search: URLSearchParams, group: GroupName): string[] {
  const seen = new Set<string>();
  for (const raw of search.getAll(GROUP_KEYS[group])) {
    const value = clean(raw, MAX_LENGTH[group]);
    if (!value || (group === 'prices' && !PRICE_RANGE.test(value))) continue;
    seen.add(value);
    if (seen.size >= MAX_VALUES) break;
  }
  return [...seen];
}

export function parseCatalogState(search: URLSearchParams): CatalogState {
  const page = Number.parseInt(search.get('pagina') ?? '1', 10);
  const sort = SORT_FROM_URL[(search.get('orden') ?? '') as keyof typeof SORT_FROM_URL];
  return {
    categories: valuesOf(search, 'categories'),
    sizes: valuesOf(search, 'sizes'),
    colors: valuesOf(search, 'colors'),
    prices: valuesOf(search, 'prices'),
    q: clean(search.get('q'), 100),
    available: search.get('disponibles') === '1',
    sort: sort ?? 'new',
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

// Lo que se le pide a la API.
export const toFilterParams = (state: CatalogState): FilterParams => ({
  category: state.categories,
  size: state.sizes,
  color: state.colors,
  price: state.prices,
  q: state.q ?? undefined,
  available: state.available,
});

export const toListParams = (state: CatalogState): ListParams => ({
  ...toFilterParams(state),
  page: state.page,
  pageSize: CATALOG_PAGE_SIZE,
  sort: state.sort,
});

// Los filtros como pares clave-valor de la URL de la tienda (orden fijo: misma selección, misma URL).
export function filterEntries(state: CatalogState): [string, string][] {
  const entries: [string, string][] = [];
  for (const group of GROUP_NAMES)
    for (const value of [...state[group]].sort()) entries.push([GROUP_KEYS[group], value]);
  if (state.q) entries.push(['q', state.q]);
  if (state.available) entries.push(['disponibles', '1']);
  return entries;
}

// URL de la tienda para un estado (lo que es por omisión no se escribe).
export function catalogHref(state: CatalogState): string {
  const search = new URLSearchParams(filterEntries(state));
  if (state.sort !== 'new') search.set('orden', SORT_TO_URL[state.sort]);
  if (state.page > 1) search.set('pagina', String(state.page));
  const text = search.toString();
  return text ? `/catalogo?${text}` : '/catalogo';
}

// La misma URL de `catalogHref` hacia la ruta que entrega una página para la carga continua.
export const catalogChunkHref = (state: CatalogState): string =>
  catalogHref(state).replace('/catalogo', '/catalogo/mas');

// Cambiar un filtro vuelve a la página 1 (los resultados cambian); cambiar solo la página no toca los filtros.
export const withFilter = (state: CatalogState, change: Partial<CatalogState>): CatalogState => ({
  ...state,
  ...change,
  page: 'page' in change ? (change.page as number) : 1,
});

/** Sin filtros de grupo ni disponibilidad (la búsqueda y el orden se conservan). */
export const clearedFilters = (state: CatalogState): CatalogState =>
  withFilter(state, { categories: [], sizes: [], colors: [], prices: [], available: false });

/** Cuántas opciones hay marcadas (las que cuenta «Filtrar (N)»). */
export const activeCount = (state: CatalogState): number =>
  GROUP_NAMES.reduce((sum, group) => sum + state[group].length, 0) + (state.available ? 1 : 0);

// Una página con más de un valor en algún grupo repite resultados de otras: no se indexa.
export const hasMultipleValues = (state: CatalogState): boolean =>
  GROUP_NAMES.some((group) => state[group].length > 1);

/** «Bs 100» si el mínimo y el máximo coinciden, si no «Bs 100 a 130». */
export function priceLabel(min: number, max: number): string {
  return min === max ? `Bs ${String(min)}` : `Bs ${String(min)} a ${String(max)}`;
}

export const priceValue = (min: number, max: number): string => `${String(min)}-${String(max)}`;

function labelOfRange(value: string): string {
  const [min = 0, max = 0] = value.split('-').map(Number);
  return priceLabel(min, max);
}

export interface Chip {
  label: string;
  /** Enlace que quita ese filtro. */
  href: string;
}

const without = (values: string[], value: string): string[] => values.filter((v) => v !== value);

// Los filtros activos como chips, uno por opción marcada, que se quitan con un toque.
export function activeChips(state: CatalogState, filters: Filters): Chip[] {
  const chips: Chip[] = [];
  const add = (label: string, change: Partial<CatalogState>): void => {
    chips.push({ label, href: catalogHref(withFilter(state, change)) });
  };
  for (const slug of state.categories)
    add(filters.categories.find((c) => c.slug === slug)?.name ?? slug, {
      categories: without(state.categories, slug),
    });
  for (const size of state.sizes) add(`Talla ${size}`, { sizes: without(state.sizes, size) });
  for (const key of state.colors)
    add(filters.colors.find((c) => c.key === key)?.name ?? key, {
      colors: without(state.colors, key),
    });
  for (const range of state.prices)
    add(labelOfRange(range), { prices: without(state.prices, range) });
  if (state.q) add(`“${state.q}”`, { q: null });
  if (state.available) add('Solo disponibles', { available: false });
  return chips;
}

export const totalPages = (total: number, pageSize: number): number =>
  Math.max(1, Math.ceil(total / pageSize));

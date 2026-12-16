import type { CatalogCriteria } from './catalog-criteria.js';
import { colorFamily } from './color-family.js';
import { type PriceBracket, type PriceRange, priceBrackets } from './price-brackets.js';

// Una variante activa de un modelo publicado, con lo que hace falta para contar opciones.
export interface FacetRow {
  readonly productId: string;
  readonly categorySlug: string;
  readonly categoryName: string;
  readonly size: string;
  readonly color: string | null;
  readonly priceCents: number;
  readonly available: number;
  // Si el nombre del modelo cumple el texto buscado (true si no se busca texto).
  readonly textMatch: boolean;
}

export interface PublicFilters {
  total: number;
  categories: { name: string; slug: string; count: number }[];
  sizes: { size: string; count: number }[];
  colors: { key: string; name: string; count: number }[];
  prices: { minCents: number; maxCents: number; count: number }[];
  availableCount: number;
}

type Group = 'category' | 'size' | 'color' | 'price' | 'available';

const inRanges = (cents: number, ranges: readonly PriceRange[]): boolean =>
  ranges.some((range) => cents >= range.minCents && cents <= range.maxCents);

// La fila cumple los filtros de TODOS los grupos menos `skip` (los del propio grupo no cuentan).
function matches(row: FacetRow, criteria: CatalogCriteria, skip?: Group): boolean {
  if (!row.textMatch) return false;
  const { categorySlugs, sizes, colorKeys, priceRanges } = criteria;
  if (skip !== 'category' && categorySlugs.length && !categorySlugs.includes(row.categorySlug)) {
    return false;
  }
  if (skip !== 'size' && sizes.length && !sizes.includes(row.size)) return false;
  if (skip !== 'color' && colorKeys.length) {
    const key = colorFamily(row.color)?.key;
    if (!key || !colorKeys.includes(key)) return false;
  }
  if (skip !== 'price' && priceRanges.length && !inRanges(row.priceCents, priceRanges)) {
    return false;
  }
  return skip === 'available' || !criteria.onlyAvailable || row.available > 0;
}

// Cuántos MODELOS (no variantes) hay por valor de `keyOf`, entre las filas que pasan los filtros de los
// otros grupos.
function countModels(
  rows: readonly FacetRow[],
  criteria: CatalogCriteria,
  skip: Group,
  keysOf: (row: FacetRow) => readonly string[]
): Map<string, number> {
  const seen = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!matches(row, criteria, skip)) continue;
    for (const key of keysOf(row)) {
      const set = seen.get(key) ?? new Set<string>();
      set.add(row.productId);
      seen.set(key, set);
    }
  }
  return new Map([...seen].map(([key, set]) => [key, set.size]));
}

const bySize = (a: string, b: string): number => {
  const [na, nb] = [Number(a), Number(b)];
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  if (!Number.isNaN(na)) return -1;
  if (!Number.isNaN(nb)) return 1;
  return a.localeCompare(b);
};

// Modelos distintos de las filas, por valor, SIN ningún filtro (para ordenar sin que la lista salte).
function catalogCounts(rows: readonly FacetRow[], keyOf: (row: FacetRow) => string | null) {
  const sets = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    sets.set(key, (sets.get(key) ?? new Set<string>()).add(row.productId));
  }
  return sets;
}

interface FacetCounts {
  categories: Map<string, number>;
  sizes: Map<string, number>;
  colors: Map<string, number>;
  brackets: Map<string, number>;
  available: number;
}

function facetCounts(
  rows: readonly FacetRow[],
  criteria: CatalogCriteria,
  brackets: readonly PriceBracket[]
): FacetCounts {
  return {
    categories: countModels(rows, criteria, 'category', (row) => [row.categorySlug]),
    sizes: countModels(rows, criteria, 'size', (row) => [row.size]),
    colors: countModels(rows, criteria, 'color', (row) => {
      const family = colorFamily(row.color);
      return family ? [family.key] : [];
    }),
    brackets: countModels(rows, criteria, 'price', (row) =>
      brackets.flatMap((bracket, index) =>
        inRanges(row.priceCents, [bracket]) ? [String(index)] : []
      )
    ),
    available:
      countModels(rows, criteria, 'available', (row) => (row.available > 0 ? ['yes'] : [])).get(
        'yes'
      ) ?? 0,
  };
}

function categoryFilters(
  rows: readonly FacetRow[],
  counts: Map<string, number>
): PublicFilters['categories'] {
  const categories = new Map(rows.map((row) => [row.categorySlug, row.categoryName]));
  return [...categories]
    .map(([slug, name]) => ({ name, slug, count: counts.get(slug) ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
}

function sizeFilters(
  rows: readonly FacetRow[],
  counts: Map<string, number>
): PublicFilters['sizes'] {
  const sizeSet = [...new Set(rows.map((row) => row.size))];
  return sizeSet.sort(bySize).map((size) => ({ size, count: counts.get(size) ?? 0 }));
}

function colorFilters(
  rows: readonly FacetRow[],
  counts: Map<string, number>
): PublicFilters['colors'] {
  const colorNames = new Map(
    rows.flatMap((row) => {
      const family = colorFamily(row.color);
      return family ? [[family.key, family.name] as const] : [];
    })
  );
  const colorTotals = catalogCounts(rows, (row) => colorFamily(row.color)?.key ?? null);
  return [...colorNames]
    .map(([key, name]) => ({ key, name, count: counts.get(key) ?? 0 }))
    .sort(
      (a, b) =>
        (colorTotals.get(b.key)?.size ?? 0) - (colorTotals.get(a.key)?.size ?? 0) ||
        a.name.localeCompare(b.name)
    );
}

// Calcula los filtros dinámicos. `rows` son TODAS las variantes activas de los modelos publicados; el
// orden de cada lista no depende de los filtros.
export function computeFilters(
  rows: readonly FacetRow[],
  criteria: CatalogCriteria
): PublicFilters {
  const total = new Set(rows.filter((row) => matches(row, criteria)).map((row) => row.productId))
    .size;
  const brackets = priceBrackets(rows.map((row) => row.priceCents));
  const counts = facetCounts(rows, criteria, brackets);
  return {
    total,
    categories: categoryFilters(rows, counts.categories),
    sizes: sizeFilters(rows, counts.sizes),
    colors: colorFilters(rows, counts.colors),
    prices: brackets.map((bracket, index) => ({
      minCents: bracket.minCents,
      maxCents: bracket.maxCents,
      count: counts.brackets.get(String(index)) ?? 0,
    })),
    availableCount: counts.available,
  };
}

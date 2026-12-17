import { randomUUID } from 'node:crypto';
import type { CatalogCriteria } from '../domain/catalog-criteria.js';
import { computeFilters, type FacetRow } from '../domain/catalog-facets.js';
import { colorFamily, slugify } from '../domain/color-family.js';
import type {
  PublicCatalogReader,
  PublicFilters,
  PublicListFilter,
  PublishedPhoto,
  PublishedProduct,
  PublishedSlug,
  PublishedVariant,
} from '../domain/public-catalog.reader.port.js';
import { Money } from '../domain/value-objects/money.vo.js';
import type { SeedProductSpec, SeedVariantSpec } from './public-catalog-reader.contract.js';

interface StoredVariant extends Required<Omit<SeedVariantSpec, 'color'>> {
  color: string | null;
}

interface StoredProduct {
  id: string;
  slug: string;
  name: string;
  categoryName: string;
  categorySlug: string;
  active: boolean;
  categoryActive: boolean;
  variants: StoredVariant[];
  photos: PublishedPhoto[];
  createdAt: Date;
}

const BASE = new Date('2026-12-01T00:00:00.000Z').getTime();

const isPublished = (product: StoredProduct): boolean =>
  product.active && product.categoryActive && product.variants.some((variant) => variant.active);

// Fake del puerto: la prueba siembra cada producto con `seed`. Aplica la misma regla de «publicado»
// que la consulta real; el contrato garantiza que no diverge.
export class InMemoryPublicCatalogReader implements PublicCatalogReader {
  private readonly products: StoredProduct[] = [];

  seed(spec: SeedProductSpec): string {
    const variants = (spec.variants ?? [{ sku: `SKU-${spec.slug}` }]).map(storedVariant);
    const createdAt = new Date(BASE + this.products.length * 1000);
    const name = spec.name ?? `Producto ${spec.slug}`;
    const [active, categoryActive] = [spec.active ?? true, spec.categoryActive ?? true];
    const category = spec.category ?? `Categoría cat-${spec.slug}`;
    const categorySlug = spec.category ? slugify(spec.category) : `cat-${spec.slug}`;
    const base = { id: randomUUID(), slug: spec.slug, name, active, categoryActive };
    const product = { ...base, categoryName: category, categorySlug };
    const photos = (spec.photos ?? []).map(({ mediaId, color }) => ({
      mediaId,
      color: color ?? null,
    }));
    this.products.push({ ...product, variants, photos, createdAt });
    return product.id;
  }

  async list(filter: PublicListFilter): Promise<{ items: PublishedProduct[]; total: number }> {
    const matching = this.published()
      .filter((product) => matches(product, filter))
      .sort(sorter(filter.sort));
    const start = (filter.page - 1) * filter.pageSize;
    const items = matching.slice(start, start + filter.pageSize).map(toPublished);
    return { items, total: matching.length };
  }

  async findBySlug(slug: string): Promise<PublishedProduct | null> {
    const found = this.published().find((product) => product.slug === slug);
    return found ? toPublished(found) : null;
  }

  async listByIds(ids: readonly string[]): Promise<PublishedProduct[]> {
    return this.published()
      .filter((product) => ids.includes(product.id))
      .map(toPublished);
  }

  async filters(criteria: CatalogCriteria): Promise<PublicFilters> {
    const text = criteria.text?.trim().toLowerCase();
    const rows: FacetRow[] = this.published().flatMap((product) =>
      activeOf(product).map((variant) => ({
        productId: product.id,
        categorySlug: product.categorySlug,
        categoryName: product.categoryName,
        size: variant.size,
        color: variant.color,
        priceCents: variant.priceCents,
        available: variant.available,
        textMatch: !text || product.name.toLowerCase().includes(text),
      }))
    );
    return computeFilters(rows, criteria);
  }

  async slugs(): Promise<PublishedSlug[]> {
    return this.published()
      .map((product) => ({ slug: product.slug, updatedAt: product.createdAt }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  }

  private published(): StoredProduct[] {
    return this.products.filter(isPublished);
  }
}

function storedVariant(spec: SeedVariantSpec, index: number): StoredVariant {
  return {
    sku: spec.sku,
    size: spec.size ?? String(38 + index),
    color: spec.color ?? null,
    priceCents: spec.priceCents ?? 10000,
    active: spec.active ?? true,
    available: spec.available ?? 0,
  };
}

const activeOf = (product: StoredProduct): StoredVariant[] =>
  product.variants.filter((variant) => variant.active);

const minPrice = (product: StoredProduct): number =>
  Math.min(...activeOf(product).map((variant) => variant.priceCents));

// Talla, color, precio y disponible se cumplen en la misma variante.
function variantMatches(variant: StoredVariant, filter: CatalogCriteria): boolean {
  if (filter.sizes.length && !filter.sizes.includes(variant.size)) return false;
  if (
    filter.colorKeys.length &&
    !filter.colorKeys.includes(colorFamily(variant.color)?.key ?? '')
  ) {
    return false;
  }
  const { priceRanges } = filter;
  const inPrice = (range: { minCents: number; maxCents: number }): boolean =>
    variant.priceCents >= range.minCents && variant.priceCents <= range.maxCents;
  if (priceRanges.length && !priceRanges.some(inPrice)) return false;
  return !filter.onlyAvailable || variant.available > 0;
}

function matches(product: StoredProduct, filter: CatalogCriteria): boolean {
  const { categorySlugs } = filter;
  if (categorySlugs.length && !categorySlugs.includes(product.categorySlug)) return false;
  const text = filter.text?.trim().toLowerCase();
  if (text && !product.name.toLowerCase().includes(text)) return false;
  return activeOf(product).some((variant) => variantMatches(variant, filter));
}

function sorter(sort: PublicListFilter['sort']) {
  return (a: StoredProduct, b: StoredProduct): number => {
    if (sort === 'price_asc') return minPrice(a) - minPrice(b) || a.name.localeCompare(b.name);
    if (sort === 'price_desc') return minPrice(b) - minPrice(a) || a.name.localeCompare(b.name);
    return b.createdAt.getTime() - a.createdAt.getTime();
  };
}

const toVariant = (variant: StoredVariant): PublishedVariant => ({
  sku: variant.sku,
  size: variant.size,
  color: variant.color,
  price: Money.ofCents(variant.priceCents),
  available: variant.available,
});

function toPublished(product: StoredProduct): PublishedProduct {
  return {
    ...{ id: product.id, slug: product.slug, name: product.name, description: null },
    ...{ categoryName: product.categoryName, categorySlug: product.categorySlug },
    price: Money.ofCents(minPrice(product)),
    photos: product.photos,
    variants: activeOf(product).map(toVariant),
    createdAt: product.createdAt,
    updatedAt: product.createdAt,
  };
}

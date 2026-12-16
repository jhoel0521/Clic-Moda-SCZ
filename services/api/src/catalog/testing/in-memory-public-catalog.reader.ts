import { randomUUID } from 'node:crypto';
import type {
  PublicCatalogReader,
  PublicFilters,
  PublicListFilter,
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
  active: boolean;
  categoryActive: boolean;
  variants: StoredVariant[];
  createdAt: Date;
}

const BASE = new Date('2026-12-01T00:00:00.000Z').getTime();

// Tallas numéricas por valor y las de texto al final, como la consulta real.
const bySize = (a: string, b: string): number => {
  const [na, nb] = [Number(a), Number(b)];
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  if (!Number.isNaN(na)) return -1;
  if (!Number.isNaN(nb)) return 1;
  return a.localeCompare(b);
};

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
    const product = { id: randomUUID(), slug: spec.slug, name, active, categoryActive };
    this.products.push({ ...product, variants, createdAt });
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

  async filters(): Promise<PublicFilters> {
    const published = this.published();
    const slugs = [...new Set(published.map((product) => categorySlug(product)))].sort();
    const sizes = published.flatMap((product) => activeOf(product).map((variant) => variant.size));
    return {
      categories: slugs.map((slug) => ({
        name: `Categoría ${slug}`,
        slug,
        count: published.filter((product) => categorySlug(product) === slug).length,
      })),
      sizes: [...new Set(sizes)].sort(bySize),
    };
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

const categorySlug = (product: StoredProduct): string => `cat-${product.slug}`;

const minPrice = (product: StoredProduct): number =>
  Math.min(...activeOf(product).map((variant) => variant.priceCents));

const availableOf = (product: StoredProduct): number =>
  activeOf(product).reduce((sum, variant) => sum + variant.available, 0);

function matches(product: StoredProduct, filter: PublicListFilter): boolean {
  if (filter.categorySlug && categorySlug(product) !== filter.categorySlug) return false;
  if (filter.size && !activeOf(product).some((variant) => variant.size === filter.size)) {
    return false;
  }
  const text = filter.text?.trim().toLowerCase();
  if (text && !product.name.toLowerCase().includes(text)) return false;
  return !filter.onlyAvailable || availableOf(product) > 0;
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
  const slug = categorySlug(product);
  return {
    ...{ id: product.id, slug: product.slug, name: product.name, description: null },
    ...{ categoryName: `Categoría ${slug}`, categorySlug: slug },
    price: Money.ofCents(minPrice(product)),
    photoIds: [],
    variants: activeOf(product).map(toVariant),
    createdAt: product.createdAt,
    updatedAt: product.createdAt,
  };
}

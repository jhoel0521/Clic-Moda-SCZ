import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  PublicCatalogReader,
  PublicFilters,
  PublicListFilter,
  PublicSort,
  PublishedPhoto,
  PublishedProduct,
  PublishedSlug,
  PublishedVariant,
} from '../../domain/public-catalog.reader.port.js';
import type { CatalogCriteria } from '../../domain/catalog-criteria.js';
import { computeFilters, type FacetRow } from '../../domain/catalog-facets.js';
import { colorFamily } from '../../domain/color-family.js';
import { Money } from '../../domain/value-objects/money.vo.js';
import { PUBLISHED } from './published.sql.js';

// Disponible de una variante: en mano menos reservado (0 si no tiene fila de stock).
const VARIANT_AVAILABLE = 'COALESCE(s.on_hand - s.reserved, 0)';

// Precio "desde" del modelo: el menor de sus variantes activas.
const PRICE = `(SELECT MIN(v.price_cents) FROM product_variants v WHERE v.product_id = p.id AND v.active)`;

const ORDER: Record<PublicSort, string> = {
  new: 'p.created_at DESC, p.id',
  price_asc: `${PRICE} ASC, p.name, p.id`,
  price_desc: `${PRICE} DESC, p.name, p.id`,
};

const escapeLike = (term: string): string => term.replace(/[\\%_]/g, (char) => `\\${char}`);

interface Where {
  sql: string;
  params: unknown[];
}

// Condiciones sobre UNA misma variante (las dos primeras son el enlace con el producto y que esté activa).
function variantConditions(
  criteria: CatalogCriteria,
  colors: readonly string[],
  bind: (value: unknown) => string
): string[] {
  const onVariant: string[] = ['v.product_id = p.id', 'v.active'];
  if (criteria.sizes.length) onVariant.push(`v.size = ANY(${bind([...criteria.sizes])}::text[])`);
  if (criteria.colorKeys.length) onVariant.push(`v.color = ANY(${bind([...colors])}::text[])`);
  if (criteria.priceRanges.length) {
    const ranges = criteria.priceRanges.map(
      (range) =>
        `(v.price_cents BETWEEN ${bind(range.minCents)}::int AND ${bind(range.maxCents)}::int)`
    );
    onVariant.push(`(${ranges.join(' OR ')})`);
  }
  if (criteria.onlyAvailable) onVariant.push(`${VARIANT_AVAILABLE} > 0`);
  return onVariant;
}

// Condiciones de un listado, con parámetros numerados ($1, $2…); todo valor va por parámetro.
// `colors` son los textos de color tal como están en la base (ya resueltos desde las claves de familia).
// Talla, color, precio y disponible se piden en UNA sola variante (el mismo EXISTS).
function where(criteria: CatalogCriteria, colors: readonly string[]): Where {
  const params: unknown[] = [];
  const conditions = [PUBLISHED];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${String(params.length)}`;
  };
  if (criteria.categorySlugs.length) {
    conditions.push(`c.slug = ANY(${bind([...criteria.categorySlugs])}::text[])`);
  }
  if (criteria.text?.trim()) {
    conditions.push(`p.name ILIKE ${bind(`%${escapeLike(criteria.text.trim())}%`)}`);
  }
  const onVariant = variantConditions(criteria, colors, bind);
  if (onVariant.length > 2) {
    conditions.push(`EXISTS (SELECT 1 FROM product_variants v
      LEFT JOIN stock_levels s ON s.variant_id = v.id WHERE ${onVariant.join(' AND ')})`);
  }
  return { sql: conditions.join(' AND '), params };
}

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  category_name: string;
  category_slug: string;
  price_cents: number;
  created_at: Date;
  updated_at: Date;
}

const PRODUCT_COLUMNS = `p.id, p.slug, p.name, p.description, c.name AS category_name, c.slug AS category_slug,
  ${PRICE} AS price_cents, p.created_at, p.updated_at`;

@Injectable()
export class SqlPublicCatalogReader implements PublicCatalogReader {
  constructor(private readonly dataSource: DataSource) {}

  async list(filter: PublicListFilter): Promise<{ items: PublishedProduct[]; total: number }> {
    const { sql, params } = where(filter, await this.colorsOf(filter.colorKeys));
    const from = `FROM products p JOIN categories c ON c.id = p.category_id WHERE ${sql}`;
    const [count]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*) AS total ${from}`,
      params
    );
    const offset = (filter.page - 1) * filter.pageSize;
    const rows: ProductRow[] = await this.dataSource.query(
      `SELECT ${PRODUCT_COLUMNS} ${from} ORDER BY ${ORDER[filter.sort]} LIMIT ${String(filter.pageSize)} OFFSET ${String(offset)}`,
      params
    );
    return { items: await this.assemble(rows), total: Number(count?.total ?? 0) };
  }

  async findBySlug(slug: string): Promise<PublishedProduct | null> {
    const rows: ProductRow[] = await this.dataSource.query(
      `SELECT ${PRODUCT_COLUMNS} FROM products p JOIN categories c ON c.id = p.category_id
        WHERE ${PUBLISHED} AND p.slug = $1`,
      [slug]
    );
    return (await this.assemble(rows))[0] ?? null;
  }

  async listByIds(ids: readonly string[]): Promise<PublishedProduct[]> {
    if (ids.length === 0) return [];
    const rows: ProductRow[] = await this.dataSource.query(
      `SELECT ${PRODUCT_COLUMNS} FROM products p JOIN categories c ON c.id = p.category_id
        WHERE ${PUBLISHED} AND p.id = ANY($1::uuid[]) ORDER BY p.created_at DESC, p.id`,
      [[...ids]]
    );
    return this.assemble(rows);
  }

  // Los textos de color reales que pertenecen a esas familias (el filtro por familia se resuelve aquí).
  private async colorsOf(keys: readonly string[]): Promise<string[]> {
    if (keys.length === 0) return [];
    const rows: { color: string }[] = await this.dataSource.query(
      'SELECT DISTINCT v.color FROM product_variants v WHERE v.active AND v.color IS NOT NULL'
    );
    return rows
      .map((row) => row.color)
      .filter((color) => keys.includes(colorFamily(color)?.key ?? ''));
  }

  // UNA consulta con todas las variantes activas de los modelos publicados; el conteo es dominio puro.
  async filters(criteria: CatalogCriteria): Promise<PublicFilters> {
    const params: unknown[] = [];
    const text = criteria.text?.trim();
    if (text) params.push(`%${escapeLike(text)}%`);
    const textMatch = text ? 'p.name ILIKE $1' : 'true';
    const rows: FacetRowSql[] = await this.dataSource.query(
      `SELECT p.id AS product_id, c.slug AS category_slug, c.name AS category_name, v.size, v.color,
              v.price_cents, COALESCE(s.on_hand - s.reserved, 0) AS available, ${textMatch} AS text_match
         FROM products p JOIN categories c ON c.id = p.category_id
         JOIN product_variants v ON v.product_id = p.id AND v.active
         LEFT JOIN stock_levels s ON s.variant_id = v.id
        WHERE ${PUBLISHED}`,
      params
    );
    return computeFilters(rows.map(toFacetRow), criteria);
  }

  async slugs(): Promise<PublishedSlug[]> {
    const rows: { slug: string; updated_at: Date }[] = await this.dataSource.query(
      `SELECT p.slug, p.updated_at FROM products p JOIN categories c ON c.id = p.category_id
        WHERE ${PUBLISHED} ORDER BY p.slug`
    );
    return rows.map((row) => ({ slug: row.slug, updatedAt: row.updated_at }));
  }

  // Variantes con su disponible y fotos de TODOS los productos en dos consultas (sin N+1).
  private async assemble(rows: ProductRow[]): Promise<PublishedProduct[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const variants = await this.variantsOf(ids);
    const photos = await this.photosOf(ids);
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      categoryName: row.category_name,
      categorySlug: row.category_slug,
      price: Money.ofCents(Number(row.price_cents)),
      photos: photos.get(row.id) ?? [],
      variants: variants.get(row.id) ?? [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  private async variantsOf(ids: string[]): Promise<Map<string, PublishedVariant[]>> {
    const rows: VariantRow[] = await this.dataSource.query(
      `SELECT v.product_id, v.sku, v.size, v.color, v.price_cents,
              COALESCE(s.on_hand - s.reserved, 0) AS available
           FROM product_variants v LEFT JOIN stock_levels s ON s.variant_id = v.id
          WHERE v.product_id = ANY($1) AND v.active ORDER BY v.created_at, v.sku`,
      [ids]
    );
    return group(rows, (row) => row.product_id, toPublishedVariant);
  }

  private async photosOf(ids: string[]): Promise<Map<string, PublishedPhoto[]>> {
    const rows: { product_id: string; media_id: string; color: string | null }[] =
      await this.dataSource.query(
        `SELECT product_id, media_id, color FROM product_photos
          WHERE product_id = ANY($1) ORDER BY position`,
        [ids]
      );
    return group(
      rows,
      (row) => row.product_id,
      (row) => ({ mediaId: row.media_id, color: row.color })
    );
  }
}

interface FacetRowSql {
  product_id: string;
  category_slug: string;
  category_name: string;
  size: string;
  color: string | null;
  price_cents: number;
  available: string;
  text_match: boolean;
}

const toFacetRow = (row: FacetRowSql): FacetRow => ({
  productId: row.product_id,
  categorySlug: row.category_slug,
  categoryName: row.category_name,
  size: row.size,
  color: row.color,
  priceCents: Number(row.price_cents),
  available: Number(row.available),
  textMatch: row.text_match,
});

interface VariantRow {
  product_id: string;
  sku: string;
  size: string;
  color: string | null;
  price_cents: number;
  available: string;
}

const toPublishedVariant = (row: VariantRow): PublishedVariant => ({
  sku: row.sku,
  size: row.size,
  color: row.color,
  price: Money.ofCents(Number(row.price_cents)),
  available: Number(row.available),
});

function group<Row, Item>(
  rows: Row[],
  key: (row: Row) => string,
  item: (row: Row) => Item
): Map<string, Item[]> {
  const grouped = new Map<string, Item[]>();
  for (const row of rows) grouped.set(key(row), [...(grouped.get(key(row)) ?? []), item(row)]);
  return grouped;
}

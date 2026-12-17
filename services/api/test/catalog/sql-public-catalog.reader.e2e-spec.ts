import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlPublicCatalogReader } from '../../src/catalog/infrastructure/persistence/sql-public-catalog.reader.js';
import {
  publicCatalogReaderContract,
  type SeedPhotoSpec,
  type SeedProductSpec,
  type SeedVariantSpec,
} from '../../src/catalog/testing/public-catalog-reader.contract.js';
import { slugify } from '../../src/catalog/domain/color-family.js';
import { publicCatalogFiltersContract } from '../../src/catalog/testing/public-catalog-filters.contract.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { truncateAll } from '../support/db.js';

let moduleRef: TestingModule;

// Una variante del producto (lo crea con la primera) con su precio y su disponible.
async function seedVariant(
  db: DataSource,
  productName: string,
  spec: SeedVariantSpec,
  index: number
): Promise<void> {
  const size = spec.size ?? String(38 + index);
  const { sku, color = null, active = true } = spec;
  const id = (await insertVariant(db, { sku, productName, size, color, active })).value;
  if (spec.priceCents !== undefined) {
    await db.query('UPDATE product_variants SET price_cents = $2 WHERE id = $1', [
      id,
      spec.priceCents,
    ]);
  }
  if (spec.available !== undefined) {
    await db.query('INSERT INTO stock_levels (variant_id, on_hand, reserved) VALUES ($1, $2, 0)', [
      id,
      spec.available,
    ]);
  }
}

// Siembra con `insertVariant` y fija el `slug` y lo activo con SQL; devuelve el id del producto.
async function seedProduct(db: DataSource, spec: SeedProductSpec): Promise<string> {
  const name = spec.name ?? `Producto ${spec.slug}`;
  const variants = spec.variants ?? [{ sku: `SKU-${spec.slug}` }];
  for (const [index, variant] of variants.entries()) await seedVariant(db, name, variant, index);
  // Un UPDATE … RETURNING devuelve `[filas, cantidad]` en TypeORM: se lee con un SELECT aparte.
  await db.query('UPDATE products SET slug = $2, active = $3 WHERE name = $1', [
    name,
    spec.slug,
    spec.active ?? true,
  ]);
  const [row]: { id: string; category_id: string }[] = await db.query(
    'SELECT id, category_id FROM products WHERE name = $1',
    [name]
  );
  const categoryId = spec.category ? await sharedCategory(db, spec.category) : row?.category_id;
  if (categoryId !== row?.category_id) {
    await db.query('UPDATE products SET category_id = $2 WHERE id = $1', [row?.id, categoryId]);
  }
  await db.query('UPDATE categories SET active = $2 WHERE id = $1', [
    categoryId,
    spec.categoryActive ?? true,
  ]);
  await seedPhotos(db, row?.id as string, spec.photos ?? []);
  return row?.id as string;
}

// Las fotos del producto, en orden, cada una con su color (o sin él).
async function seedPhotos(
  db: DataSource,
  productId: string,
  photos: SeedPhotoSpec[]
): Promise<void> {
  for (const [position, photo] of photos.entries()) {
    await db.query(
      'INSERT INTO product_photos (product_id, position, media_id, color) VALUES ($1, $2, $3, $4)',
      [productId, position, photo.mediaId, photo.color ?? null]
    );
  }
}

// La categoría con ese nombre (la crea si no existe): varios productos pueden compartirla.
async function sharedCategory(db: DataSource, name: string): Promise<string> {
  const slug = slugify(name);
  const [found]: { id: string }[] = await db.query('SELECT id FROM categories WHERE slug = $1', [
    slug,
  ]);
  if (found) return found.id;
  const id = randomUUID();
  await db.query('INSERT INTO categories (id, name, slug) VALUES ($1, $2, $3)', [id, name, slug]);
  return id;
}

describe('SqlPublicCatalogReader (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  publicCatalogReaderContract('SQL + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return { reader: new SqlPublicCatalogReader(db), seed: (spec) => seedProduct(db, spec) };
  });

  publicCatalogFiltersContract('SQL + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return { reader: new SqlPublicCatalogReader(db), seed: (spec) => seedProduct(db, spec) };
  });
});

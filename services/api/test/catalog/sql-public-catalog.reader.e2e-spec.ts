import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlPublicCatalogReader } from '../../src/catalog/infrastructure/persistence/sql-public-catalog.reader.js';
import {
  publicCatalogReaderContract,
  type SeedProductSpec,
  type SeedVariantSpec,
} from '../../src/catalog/testing/public-catalog-reader.contract.js';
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
  await db.query('UPDATE categories SET active = $2 WHERE id = $1', [
    row?.category_id,
    spec.categoryActive ?? true,
  ]);
  return row?.id as string;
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
});

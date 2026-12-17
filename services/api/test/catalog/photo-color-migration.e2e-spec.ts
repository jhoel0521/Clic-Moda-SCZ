import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'AddPhotoColor1795500000002';
const media = (n: number): string => `0a1b2c3d-0000-4000-8000-${String(n).padStart(12, '0')}`;

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

beforeEach(async () => {
  await restoreMigrations(db);
  await truncateAll(db);
});

async function photoColumns(): Promise<string[]> {
  const rows: { column_name: string }[] = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'product_photos'`
  );
  return rows.map((row) => row.column_name);
}

// Un producto con tres fotos guardadas con la forma de antes: sin la columna del color.
async function productWithLegacyPhotos(): Promise<string> {
  await insertVariant(db, { sku: 'OLD-1', productName: 'Bota antigua' });
  const [row]: { id: string }[] = await db.query(`SELECT id FROM products LIMIT 1`);
  for (const [position, n] of [3, 1, 2].entries()) {
    await db.query(
      `INSERT INTO product_photos (product_id, position, media_id) VALUES ($1, $2, $3)`,
      [row?.id, position, media(n)]
    );
  }
  return row?.id as string;
}

describe('PP «Photos saved before this change»', () => {
  it('las fotos guardadas antes de la migración vienen sin color y en su mismo orden', async () => {
    await undoUntil(db, MIGRATION);
    const productId = await productWithLegacyPhotos();

    await restoreMigrations(db);
    const rows = await db.query(
      `SELECT media_id, color FROM product_photos WHERE product_id = $1 ORDER BY position`,
      [productId]
    );

    expect(rows).toEqual([
      { media_id: media(3), color: null },
      { media_id: media(1), color: null },
      { media_id: media(2), color: null },
    ]);
  });
});

describe('restricciones de la columna del color', () => {
  it('guarda un color y rechaza el texto vacío', async () => {
    const productId = await productWithLegacyPhotos();
    const set = (color: string) =>
      db.query(`UPDATE product_photos SET color = $2 WHERE product_id = $1 AND position = 0`, [
        productId,
        color,
      ]);

    await set('Negro');
    await expect(set('')).rejects.toThrow('CK_product_photos_color');
  });
});

describe('vuelta atrás de la migración del color', () => {
  it('se deshace sin la columna, conserva las fotos y se rehace', async () => {
    await productWithLegacyPhotos();

    await undoUntil(db, MIGRATION);
    const without = await photoColumns();
    const kept = await db.query(`SELECT count(*)::int AS n FROM product_photos`);
    await restoreMigrations(db);
    const withAgain = await photoColumns();

    expect(without).not.toContain('color');
    expect(kept[0].n).toBe(3);
    expect(withAgain).toContain('color');
  });
});

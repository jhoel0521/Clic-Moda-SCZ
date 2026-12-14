import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type {
  DescribedVariantSpec,
  PhotoSpec,
} from '../../src/orders/testing/line-descriptions.contract.js';
import { insertVariant } from '../inventory/inventory-sql.js';

let phoneSequence = 0;

// Una clienta real (los pedidos tienen clave foránea hacia `customers`); devuelve su id.
export async function insertCustomer(db: DataSource): Promise<string> {
  const id = randomUUID();
  const phone = `+5917${String(++phoneSequence).padStart(7, '0')}`;
  await db.query('INSERT INTO customers (id, phone) VALUES ($1, $2)', [id, phone]);
  return id;
}

// Una variante real, activa y publicada, para las líneas de un pedido; devuelve su id. Cada una en
// su propio producto, porque talla y color no se repiten dentro de un producto.
export async function insertOrderVariant(db: DataSource): Promise<string> {
  const suffix = randomUUID().slice(0, 8);
  const info = { productName: `Zapato de pedido ${suffix}`, sku: `SKU-${suffix}` };
  return (await insertVariant(db, info)).value;
}

// El producto de un `slug` (lo crea con su categoría y sus fotos si no existe) y si es nuevo.
async function describedProduct(
  db: DataSource,
  input: DescribedVariantSpec
): Promise<{ id: string; isNew: boolean }> {
  const found: { id: string }[] = await db.query('SELECT id FROM products WHERE slug = $1', [
    input.slug,
  ]);
  if (found[0]) return { id: found[0].id, isNew: false };
  const [categoryId, id] = [randomUUID(), randomUUID()];
  await db.query('INSERT INTO categories (id, name, slug, active) VALUES ($1, $2, $3, true)', [
    categoryId,
    `cat-${categoryId}`,
    `cat-${categoryId}`,
  ]);
  await db.query(
    'INSERT INTO products (id, category_id, name, slug, active) VALUES ($1, $2, $3, $4, $5)',
    [id, categoryId, input.productName, input.slug, input.productActive ?? true]
  );
  return { id, isNew: true };
}

// Una foto: su imagen (salvo que esté borrada) y su fila en `product_photos`.
async function insertPhoto(db: DataSource, productId: string, photo: PhotoSpec): Promise<void> {
  const mediaId = randomUUID();
  if (!photo.deleted) {
    await db.query(
      `INSERT INTO media_assets (id, alt, width, height, master_mime, revision, published)
       VALUES ($1, $2, 800, 800, 'image/jpeg', $3, $4)`,
      [mediaId, photo.alt, photo.revision, photo.published]
    );
  }
  await db.query(
    'INSERT INTO product_photos (product_id, position, media_id) VALUES ($1, $2, $3)',
    [productId, photo.position, mediaId]
  );
}

// Una variante con su producto (compartido por `slug`), su categoría y sus fotos; devuelve su id.
export async function insertDescribedVariant(
  db: DataSource,
  input: DescribedVariantSpec
): Promise<string> {
  const product = await describedProduct(db, input);
  if (product.isNew) {
    for (const photo of input.photos ?? []) await insertPhoto(db, product.id, photo);
  }
  const id = randomUUID();
  await db.query(
    `INSERT INTO product_variants (id, product_id, sku, size, color, price_cents, active)
     VALUES ($1, $2, $3, $4, $5, 10000, $6)`,
    [id, product.id, `SKU-${id}`, input.size, input.color, input.variantActive ?? true]
  );
  return id;
}

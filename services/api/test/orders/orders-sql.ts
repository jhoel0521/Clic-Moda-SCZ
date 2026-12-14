import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type {
  DeskLineSpec,
  DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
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

let sizeSequence = 0;

// La clienta de un teléfono: la reutiliza si ya existe; devuelve su id.
async function customerByPhone(
  db: DataSource,
  customer: { phone: string; name: string | null }
): Promise<string> {
  const found: { id: string }[] = await db.query('SELECT id FROM customers WHERE phone = $1', [
    customer.phone,
  ]);
  if (found[0]) return found[0].id;
  const id = randomUUID();
  await db.query('INSERT INTO customers (id, phone, name) VALUES ($1, $2, $3)', [
    id,
    customer.phone,
    customer.name,
  ]);
  return id;
}

// La variante de un SKU: la reutiliza si ya existe (el SKU es único) o la crea en su producto.
async function variantBySku(db: DataSource, line: DeskLineSpec): Promise<string> {
  const found: { id: string }[] = await db.query('SELECT id FROM product_variants WHERE sku = $1', [
    line.sku,
  ]);
  if (found[0]) return found[0].id;
  const size = String(++sizeSequence);
  return (await insertVariant(db, { sku: line.sku, productName: line.productName, size })).value;
}

// El pedido; con `number` fijo (undefined si no) usa `OVERRIDING SYSTEM VALUE` y lo recibe como $11.
const INSERT_ORDER = (fixed: boolean): string => `
  INSERT INTO orders (id, ${fixed ? 'number, ' : ''}customer_id, source, status, delivery_mode,
    recipient_name, attempt, status_since, payment_claimed_at, attention_reason, idempotency_key,
    request_hash, created_at, updated_at)
  ${fixed ? 'OVERRIDING SYSTEM VALUE ' : ''}VALUES ($1, ${fixed ? '$11, ' : ''}$2, $3, $4, $5, $6,
    1, $7, $8, $9, $10, repeat('a', 64), $7, $7)
  RETURNING number`;

// La reserva de una línea, con el pedido como titular (`holder_ref`).
async function insertReservation(
  db: DataSource,
  ids: { orderId: string; reservationId: string; variantId: string; lineNo: number },
  line: DeskLineSpec
): Promise<void> {
  const { reservation } = line;
  if (!reservation) return;
  const reason = reservation.status === 'REJECTED' ? 'INSUFFICIENT_STOCK' : null;
  const params: unknown[] = [ids.reservationId, ids.variantId, ids.orderId, ids.lineNo, line.units];
  params.push(reservation.status, reason, reservation.expiresAt, reservation.expiresAt);
  await db.query(
    `INSERT INTO stock_reservations (id, variant_id, holder_ref, line_no, units, status,
       reject_reason, expires_at, frozen_until)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    params
  );
}

async function insertDeskLine(
  db: DataSource,
  orderId: string,
  line: DeskLineSpec,
  lineNo: number
): Promise<void> {
  const [variantId, reservationId] = [await variantBySku(db, line), randomUUID()];
  await db.query(
    `INSERT INTO order_lines (order_id, line_no, variant_id, units, price_cents, sku, reservation_id,
       reservation_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [orderId, lineNo, variantId, line.units, line.priceCents, line.sku, reservationId, line.status]
  );
  await insertReservation(db, { orderId, reservationId, variantId, lineNo }, line);
}

// Un pedido completo para la lista del personal: la clienta (reutilizada por teléfono), las variantes
// de sus líneas, el pedido (con `number` fijo si se pide), las líneas y sus reservas.
export async function seedDeskOrder(
  db: DataSource,
  input: DeskOrderSpec
): Promise<{ id: string; number: number }> {
  const [id, customerId] = [randomUUID(), await customerByPhone(db, input.customer)];
  const values: unknown[] = [id, customerId, input.source, input.status];
  values.push(input.deliveryMode ?? 'DELIVERY', input.recipientName, input.createdAt);
  values.push(input.paymentClaimedAt ?? null, input.attentionReason ?? null, randomUUID());
  if (input.number !== undefined) values.push(input.number);
  const rows: { number: string }[] = await db.query(
    INSERT_ORDER(input.number !== undefined),
    values
  );
  for (const [index, line] of input.lines.entries()) await insertDeskLine(db, id, line, index + 1);
  return { id, number: Number(rows[0]?.number) };
}

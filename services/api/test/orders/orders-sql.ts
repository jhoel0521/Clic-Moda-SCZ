import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type {
  DeliveryMode,
  DeliveryStatus,
} from '../../src/orders/domain/value-objects/order-values.js';
import type {
  DeskLineSpec,
  DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import type {
  DescribedVariantSpec,
  PhotoSpec,
} from '../../src/orders/testing/line-descriptions.contract.js';
import { OrderLinkCode } from '../../src/orders/domain/value-objects/order-link-code.vo.js';
import { insertVariant } from '../inventory/inventory-sql.js';

let phoneSequence = 0;

// Un código de enlace válido y distinto cada vez, para los pedidos que las pruebas siembran con SQL.
export const testLinkCode = (): string => OrderLinkCode.generate().value;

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
    'INSERT INTO product_photos (product_id, position, media_id, color) VALUES ($1, $2, $3, $4)',
    [productId, photo.position, mediaId, photo.color ?? null]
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

// Las columnas de entrega de un pedido sembrado, en el orden de `deliveryValues`.
interface DeliverySeed {
  deliveryStatus?: DeliveryStatus;
  deliveredAt?: Date;
  deliveryAddress?: string | null;
  // De aquí salen las horas de los pasos que la prueba no fija.
  base: Date;
}

// Los valores de `delivery_status`, `prepared_at`, `prepared_by`, `delivered_at`, `delivered_by` y
// `delivery_address`: un paso avanzado lleva su hora y su persona para que la base lo acepte.
function deliveryValues(seed: DeliverySeed): unknown[] {
  const status = seed.deliveryStatus ?? 'PENDING';
  const prepared = status !== 'PENDING';
  const delivered = status === 'DELIVERED';
  return [
    ...[status, prepared ? seed.base : null, prepared ? randomUUID() : null],
    ...[delivered ? (seed.deliveredAt ?? seed.base) : null, delivered ? randomUUID() : null],
    seed.deliveryAddress ?? null,
  ];
}

// El pedido; con `number` fijo (undefined si no) usa `OVERRIDING SYSTEM VALUE` y lo recibe como $19.
const INSERT_ORDER = (fixed: boolean): string => `
  INSERT INTO orders (id, ${fixed ? 'number, ' : ''}customer_id, source, status, delivery_mode,
    recipient_name, attempt, status_since, payment_claimed_at, attention_reason, idempotency_key,
    request_hash, created_at, updated_at, paid_at, delivery_status, prepared_at, prepared_by,
    delivered_at, delivered_by, delivery_address, link_code)
  ${fixed ? 'OVERRIDING SYSTEM VALUE ' : ''}VALUES ($1, ${fixed ? '$19, ' : ''}$2, $3, $4, $5, $6,
    1, $7, $8, $9, $10, repeat('a', 64), $7, $7, $11, $12, $13, $14, $15, $16, $17, $18)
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

export async function insertDeskLine(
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
  const base = input.paidAt ?? input.createdAt;
  values.push(input.paidAt ?? null, ...deliveryValues({ ...input, base }), testLinkCode());
  if (input.number !== undefined) values.push(input.number);
  const rows: { number: string }[] = await db.query(
    INSERT_ORDER(input.number !== undefined),
    values
  );
  for (const [index, line] of input.lines.entries()) await insertDeskLine(db, id, line, index + 1);
  return { id, number: Number(rows[0]?.number) };
}

// Una cuenta de clienta real (`orders.account_id` tiene clave foránea hacia ella); devuelve su id.
export async function insertAccount(db: DataSource): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO customer_accounts (id, email, created_at, updated_at)
     VALUES ($1, $2, now(), now())`,
    [id, `cuenta-${id}@pruebas.example.bo`]
  );
  return id;
}

// La clienta de un teléfono (la reutiliza si existe); sin teléfono, una nueva con uno propio.
async function customerOf(
  db: DataSource,
  phone: string | undefined,
  name: string | null
): Promise<string> {
  if (phone === undefined) return insertCustomer(db);
  return customerByPhone(db, { phone, name });
}

// Un pedido con o sin cuenta: la clienta, el pedido (con su cuenta) y sus líneas con sus reservas.
export interface AccountOrderInput {
  accountId: string | null;
  status: DeskOrderSpec['status'];
  source?: DeskOrderSpec['source'];
  deliveryMode?: DeliveryMode;
  deliveryStatus?: DeliveryStatus;
  // La dirección de entrega: un dato personal que la vista pública no debe traer.
  deliveryAddress?: string | null;
  createdAt?: Date;
  phone?: string;
  // El nombre de la clienta y el de quien recibe: datos personales que la vista pública no debe traer.
  customerName?: string | null;
  recipientName?: string | null;
  lines?: DeskLineSpec[];
}

const INSERT_ACCOUNT_ORDER = `
  INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
    idempotency_key, request_hash, created_at, updated_at, account_id, recipient_name,
    delivery_status, prepared_at, prepared_by, delivered_at, delivered_by, delivery_address,
    link_code)
  VALUES ($1, $2, $3, $4, $8, 1, $5, $6, repeat('a', 64), $5, $5, $7, $9,
    $10, $11, $12, $13, $14, $15, $16)
  RETURNING number`;

// Siembra un pedido con `account_id`; las líneas son opcionales. Devuelve su id y su número.
export async function seedAccountOrder(
  db: DataSource,
  input: AccountOrderInput
): Promise<{ id: string; number: number; linkCode: string }> {
  const id = randomUUID();
  const customerId = await customerOf(db, input.phone, input.customerName ?? null);
  const params: unknown[] = [id, customerId, input.source ?? 'WEB', input.status];
  params.push(input.createdAt ?? new Date(), randomUUID(), input.accountId);
  params.push(input.deliveryMode ?? 'PICKUP', input.recipientName ?? null);
  params.push(...deliveryValues({ ...input, base: input.createdAt ?? new Date() }));
  const linkCode = testLinkCode();
  params.push(linkCode);
  const rows: { number: string }[] = await db.query(INSERT_ACCOUNT_ORDER, params);
  for (const [index, line] of (input.lines ?? []).entries()) {
    await insertDeskLine(db, id, line, index + 1);
  }
  return { id, number: Number(rows[0]?.number), linkCode };
}

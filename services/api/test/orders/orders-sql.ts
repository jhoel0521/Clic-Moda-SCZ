import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { RefundLine } from '../../src/orders/domain/entities/order-refund.js';
import type {
  DeliveryLogKind,
  DeliveryMode,
  DeliveryStatus,
  ReturnReason,
} from '../../src/orders/domain/value-objects/order-values.js';
import type {
  RefundKind,
  RefundMethod,
  RefundStatus,
} from '../../src/orders/domain/value-objects/refund-values.js';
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
export interface DeliverySeed {
  deliveryMode?: DeliveryMode;
  deliveryStatus?: DeliveryStatus;
  preparedAt?: Date;
  deliveredAt?: Date;
  deliveryAddress?: string | null;
  // Cada hora que no llega vale `base` solo en su propio paso (la de «preparado», en todo paso salvo
  // `PENDING`), igual que `deskRowOf`; si llega, se escribe con su persona aunque el paso sea otro.
  sentAt?: Date;
  // La ciudad solo vale con `TERMINAL` (sin ella, «Cochabamba»); la cita, solo con `PICKUP`.
  deliveryCity?: string | null;
  pickupAt?: Date | null;
  tracking?: string | null;
  // El cierre con devolución, con `RETURNED`: la hora, el motivo (sin él, `NOT_DELIVERED`) y las líneas.
  returnedAt?: Date;
  returnReason?: ReturnReason;
  returnedLines?: number[];
  // De aquí salen las horas de los pasos que la prueba no fija.
  base: Date;
}

const DELIVERY_COLUMNS = `delivery_status, prepared_at, prepared_by, delivered_at, delivered_by,
    delivery_address, sent_at, sent_by, delivery_city, pickup_at, tracking, returned_at, returned_by,
    return_reason, returned_lines`;

// Los quince marcadores de `DELIVERY_COLUMNS`, desde `$first`.
const deliveryMarks = (first: number): string =>
  Array.from({ length: 15 }, (_, index) => `$${first + index}`).join(', ');

// La hora y la persona de un paso: ambas nulas si no hay hora.
const stepOf = (at: Date | null): unknown[] => [at, at === null ? null : randomUUID()];

// La hora que fija la prueba o, si el pedido está en el paso propio de esa hora, la base.
const timeOf = (given: Date | undefined, own: boolean, base: Date): Date | null =>
  given ?? (own ? base : null);

// Ciudad, cita y seguimiento: los `CHECK` exigen su modalidad; una terminal sin ciudad usa la del falso.
function destinationValues(seed: DeliverySeed): unknown[] {
  const fallback = seed.deliveryMode === 'TERMINAL' ? 'Cochabamba' : null;
  return [seed.deliveryCity ?? fallback, seed.pickupAt ?? null, seed.tracking ?? null];
}

// El cierre: la hora, la persona, el motivo y las líneas; nulos si el pedido no está cerrado.
function returnValues(seed: DeliverySeed, returned: boolean): unknown[] {
  const reason = returned ? (seed.returnReason ?? 'NOT_DELIVERED') : null;
  const lines = returned ? (seed.returnedLines ?? []) : null;
  return [...stepOf(timeOf(seed.returnedAt, returned, seed.base)), reason, lines];
}

// Los valores de `DELIVERY_COLUMNS`, con las horas por defecto de `deskRowOf` (la base es el pago o la
// creación): cada hora lleva su persona para que la base la acepte.
function deliveryValues(seed: DeliverySeed): unknown[] {
  const status = seed.deliveryStatus ?? 'PENDING';
  const { base } = seed;
  return [
    status,
    ...stepOf(timeOf(seed.preparedAt, status !== 'PENDING', base)),
    ...stepOf(timeOf(seed.deliveredAt, status === 'DELIVERED', base)),
    seed.deliveryAddress ?? null,
    ...stepOf(timeOf(seed.sentAt, status === 'SENT', base)),
    ...destinationValues(seed),
    ...returnValues(seed, status === 'RETURNED'),
  ];
}

// El pedido; con `number` fijo (undefined si no) usa `OVERRIDING SYSTEM VALUE` y lo recibe como $28.
const INSERT_ORDER = (fixed: boolean): string => `
  INSERT INTO orders (id, ${fixed ? 'number, ' : ''}customer_id, source, status, delivery_mode,
    recipient_name, attempt, status_since, payment_claimed_at, attention_reason, idempotency_key,
    request_hash, created_at, updated_at, paid_at, ${DELIVERY_COLUMNS}, link_code)
  ${fixed ? 'OVERRIDING SYSTEM VALUE ' : ''}VALUES ($1, ${fixed ? '$28, ' : ''}$2, $3, $4, $5, $6,
    1, $7, $8, $9, $10, repeat('a', 64), $7, $7, $11, ${deliveryMarks(12)}, $27)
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
  // Después de los quince de la entrega y del código de enlace, que ocupan hasta `$27`.
  if (input.number !== undefined) values.push(input.number);
  const rows: { number: string }[] = await db.query(
    INSERT_ORDER(input.number !== undefined),
    values
  );
  for (const [index, line] of input.lines.entries()) await insertDeskLine(db, id, line, index + 1);
  for (const [index, refund] of (input.refunds ?? []).entries()) {
    await insertRefund(db, { ...refund, orderId: id, no: index + 1 });
  }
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
  // Lo demás que siembra `deliveryValues`: «salió», ciudad, cita, seguimiento y cierre.
  sentAt?: Date;
  deliveryCity?: string | null;
  pickupAt?: Date | null;
  tracking?: string | null;
  returnedAt?: Date;
  returnReason?: ReturnReason;
  returnedLines?: number[];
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
    ${DELIVERY_COLUMNS}, link_code)
  VALUES ($1, $2, $3, $4, $8, 1, $5, $6, repeat('a', 64), $5, $5, $7, $9,
    ${deliveryMarks(10)}, $25)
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
  const deliveryMode = input.deliveryMode ?? 'PICKUP';
  params.push(deliveryMode, input.recipientName ?? null);
  params.push(...deliveryValues({ ...input, deliveryMode, base: input.createdAt ?? new Date() }));
  const linkCode = testLinkCode();
  params.push(linkCode);
  const rows: { number: string }[] = await db.query(INSERT_ACCOUNT_ORDER, params);
  for (const [index, line] of (input.lines ?? []).entries()) {
    await insertDeskLine(db, id, line, index + 1);
  }
  return { id, number: Number(rows[0]?.number), linkCode };
}

// Una persona del personal real (el historial une `users` para el nombre); devuelve su id.
export async function insertStaffUser(db: DataSource, name: string): Promise<string> {
  const id = randomUUID();
  await db.query('INSERT INTO users (id, email, name) VALUES ($1, $2, $3)', [
    id,
    `${id}@prueba.test`,
    name,
  ]);
  return id;
}

// Una anotación del historial de entrega sembrada con SQL; `by` puede ser una persona que ya no existe.
export async function insertDeliveryLog(
  db: DataSource,
  entry: { orderId: string; kind: DeliveryLogKind; detail?: string | null; by: string; at: Date }
): Promise<void> {
  await db.query(
    `INSERT INTO order_delivery_log (order_id, kind, detail, done_by, done_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [entry.orderId, entry.kind, entry.detail ?? null, entry.by, entry.at]
  );
}

// Una devolución sembrada con SQL (order-refunds D6). Lo que no se fija toma un valor que cumple cada
// `CHECK`: `EXTRA` lleva nota; `DONE`, lo devuelto (el monto), el medio (`QR`), la hora, la persona y
// la `key`; `VOID`, la nota, la hora, la persona y la `key`. La hora de registrar o de quitar es `at` o,
// sin ella, un minuto después de abrir. Las líneas de una `PAIRS` tienen que existir en el pedido.
export interface RefundSeed {
  orderId: string;
  no: number;
  kind?: RefundKind;
  status?: RefundStatus;
  amountCents?: number;
  // Sin ella, «Pagó dos veces» en una `EXTRA` y null en las demás.
  note?: string | null;
  openedAt?: Date;
  // Sin ella, una persona cualquiera; null solo vale en una `UNUSED`.
  openedBy?: string | null;
  afterDelivery?: boolean;
  lines?: RefundLine[];
  returnedCents?: number;
  method?: RefundMethod;
  doneNote?: string | null;
  voidNote?: string;
  at?: Date;
  // Quien registró o quitó; sin ella, una persona cualquiera.
  by?: string;
  lastKey?: string | null;
}

const INSERT_REFUND = `
  INSERT INTO order_refunds (order_id, refund_no, kind, status, amount_cents, note, opened_at,
    opened_by, after_delivery, returned_cents, method, done_note, done_at, done_by, void_note,
    voided_at, voided_by, last_key)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`;

const INSERT_REFUND_LINE = `
  INSERT INTO order_refund_lines (order_id, refund_no, line_no, units, restock)
  VALUES ($1, $2, $3, $4, $5)`;

// Lo que se abre: motivo, estado, monto, nota, hora, persona y si fue después de la entrega.
function openedValues(seed: RefundSeed, openedAt: Date): unknown[] {
  const kind = seed.kind ?? 'EXTRA';
  const note = seed.note !== undefined ? seed.note : kind === 'EXTRA' ? 'Pagó dos veces' : null;
  const openedBy = seed.openedBy !== undefined ? seed.openedBy : randomUUID();
  const amount = seed.amountCents ?? 10000;
  return [
    kind,
    seed.status ?? 'DUE',
    amount,
    note,
    openedAt,
    openedBy,
    seed.afterDelivery ?? false,
  ];
}

// Lo de registrar y de quitar, en el orden de `INSERT_REFUND`: nulo lo que no es de su estado.
function settledValues(seed: RefundSeed, openedAt: Date): unknown[] {
  const status = seed.status ?? 'DUE';
  const at = seed.at ?? new Date(openedAt.getTime() + 60_000);
  const who = [at, seed.by ?? randomUUID()];
  const none = [null, null];
  const lastKey =
    seed.lastKey !== undefined ? seed.lastKey : status === 'DUE' ? null : randomUUID();
  const done =
    status === 'DONE'
      ? [
          seed.returnedCents ?? seed.amountCents ?? 10000,
          seed.method ?? 'QR',
          seed.doneNote ?? null,
        ]
      : [null, null, null];
  const voidNote = status === 'VOID' ? (seed.voidNote ?? 'No había nada que devolver') : null;
  return [
    ...[...done, ...(status === 'DONE' ? who : none)],
    ...[voidNote, ...(status === 'VOID' ? who : none), lastKey],
  ];
}

// Siembra la devolución y sus líneas.
export async function insertRefund(db: DataSource, seed: RefundSeed): Promise<void> {
  const openedAt = seed.openedAt ?? new Date();
  await db.query(INSERT_REFUND, [
    ...[seed.orderId, seed.no, ...openedValues(seed, openedAt)],
    ...settledValues(seed, openedAt),
  ]);
  for (const line of seed.lines ?? []) {
    const values = [seed.orderId, seed.no, line.lineNo, line.units, line.restock];
    await db.query(INSERT_REFUND_LINE, values);
  }
}

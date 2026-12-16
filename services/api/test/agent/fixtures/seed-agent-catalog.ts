import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ConfirmPaymentUseCase } from '../../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { PlaceOrderUseCase } from '../../../src/orders/application/use-cases/place-order.use-case.js';
import { truncateAll } from '../../support/db.js';
import { registerSubscribersAgain } from '../../support/events.js';
import { drainAll } from '../../support/work.js';
import {
  CART_CODE,
  CART_LINES,
  CATALOG_ORDERS,
  CATALOG_PRODUCTS,
  type CatalogProductData,
  type CatalogVariantData,
} from './agent-catalog.js';

// El id de cada variante por su SKU.
export type VariantIds = ReadonlyMap<string, string>;

async function insertVariantRow(
  db: DataSource,
  productId: string,
  item: CatalogVariantData
): Promise<[string, string]> {
  const variantId = randomUUID();
  await db.query(
    `INSERT INTO product_variants (id, product_id, sku, size, color, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [variantId, productId, item.sku, item.size, item.color, item.priceCents]
  );
  await db.query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)', [
    variantId,
    item.onHand,
  ]);
  return [item.sku, variantId];
}

async function insertProduct(
  db: DataSource,
  product: CatalogProductData
): Promise<[string, string][]> {
  const [categoryId, productId] = [randomUUID(), randomUUID()];
  const label = `cat-${product.slug}`;
  await db.query('INSERT INTO categories (id, name, slug) VALUES ($1, $2, $3)', [
    ...[categoryId, product.category, label],
  ]);
  await db.query('INSERT INTO products (id, category_id, name, slug) VALUES ($1, $2, $3, $4)', [
    ...[productId, categoryId, product.name, product.slug],
  ]);
  return Promise.all(product.variants.map((item) => insertVariantRow(db, productId, item)));
}

async function insertCart(db: DataSource, ids: VariantIds): Promise<void> {
  const lines = CART_LINES.map((line) => ({ variantId: ids.get(line.sku), units: line.units }));
  await db.query(
    `INSERT INTO carts (code, lines, expires_at) VALUES ($1, $2::jsonb, '2035-01-01T00:00:00Z')`,
    [CART_CODE, JSON.stringify(lines)]
  );
}

async function placeOrders(app: INestApplication, ids: VariantIds): Promise<void> {
  const place = app.get(PlaceOrderUseCase);
  const toConfirm: string[] = [];
  for (const order of CATALOG_ORDERS) {
    const { order: placed } = await place.execute({
      ...{ source: 'STAFF', customer: { phone: order.phone, name: null }, cartCode: null },
      lines: order.lines.map((line) => ({
        variantId: ids.get(line.sku) as string,
        units: line.units,
      })),
      ...{ deliveryMode: 'PICKUP', ref: null, recipientName: null, createdBy: null },
      ...{ idempotencyKey: `fixture-${order.code}`, maxWaitMs: 0 },
    });
    if (order.status === 'PAID') toConfirm.push(placed.id);
  }
  await drainAll(app);
  for (const orderId of toConfirm) {
    await app
      .get(ConfirmPaymentUseCase)
      .execute({ orderId, confirmedBy: randomUUID(), maxWaitMs: 0 });
  }
  await drainAll(app);
}

// Siembra en Postgres el catálogo de los casos: tres modelos con su stock, el pedido `A-0001` apartado de la
// dueña, el `A-0002` de otro teléfono y el carrito vigente. Vacía antes todas las tablas (también el personal) y
// reinicia el contador de pedidos para que los códigos salgan en ese orden.
// Con `truncate: false` no vacía nada: para sembrar sobre una base que ya tiene al personal.
export async function seedAgentCatalog(
  app: INestApplication,
  options: { truncate?: boolean } = {}
): Promise<VariantIds> {
  const db = app.get(DataSource);
  if (options.truncate !== false) {
    await truncateAll(db);
    await registerSubscribersAgain(app);
  }
  const ids = new Map<string, string>();
  for (const product of CATALOG_PRODUCTS) {
    for (const [sku, id] of await insertProduct(db, product)) ids.set(sku, id);
  }
  await insertCart(db, ids);
  await placeOrders(app, ids);
  return ids;
}

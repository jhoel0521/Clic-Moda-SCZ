import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  CATALOG_PRICING,
  type CatalogPricingPort,
} from '../../src/orders/application/ports/catalog-pricing.port.js';
import {
  CARTS_REPOSITORY,
  type CartsRepository,
} from '../../src/orders/domain/carts.repository.port.js';
import {
  ORDERS_REPOSITORY,
  type OrdersRepository,
} from '../../src/orders/domain/orders.repository.port.js';
import { cartsRepositoryContract } from '../../src/orders/testing/carts-repository.contract.js';
import {
  catalogPricingContract,
  type VariantSpec,
} from '../../src/orders/testing/catalog-pricing.contract.js';
import {
  ordersCreateContract,
  ordersGuardContract,
  ordersModifyContract,
  type OrdersWorld,
} from '../../src/orders/testing/orders-repository.contract.js';
import { truncateAll } from '../support/db.js';
import { insertCustomer, insertOrderVariant } from './orders-sql.js';

let moduleRef: TestingModule;

const CONSUME = 'UPDATE carts SET consumed_at = $3, order_id = $2 WHERE code = $1';
const EVENTS_OF = 'SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq';

// Carritos: el consumo lo hace `OrdersRepository.create`; aquí lo imita una sentencia directa.
function cartsContract(): void {
  cartsRepositoryContract('TypeORM + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return {
      carts: moduleRef.get<CartsRepository>(CARTS_REPOSITORY),
      consume: async (code, orderId, at) => {
        await db.query(CONSUME, [code.value, orderId, at]);
      },
    };
  });
}

// El mundo de los contratos de pedidos, con la base vacía.
async function ordersWorld(): Promise<OrdersWorld> {
  const db = moduleRef.get(DataSource);
  await truncateAll(db);
  return {
    orders: moduleRef.get<OrdersRepository>(ORDERS_REPOSITORY),
    carts: moduleRef.get<CartsRepository>(CARTS_REPOSITORY),
    newCustomer: () => insertCustomer(db),
    newVariant: () => insertOrderVariant(db),
    eventsOf: (orderId) => db.query(EVENTS_OF, [orderId]),
  };
}

// Creación completa y sus guardas, con los casos a la vez que prueban los candados de D8.
function ordersCreate(): void {
  ordersCreateContract('TypeORM + Postgres', ordersWorld);
  ordersGuardContract('TypeORM + Postgres', ordersWorld);
}

// `modify` y las lecturas; incluye dos `modify` a la vez sobre la misma fila.
function ordersModify(): void {
  ordersModifyContract('TypeORM + Postgres', ordersWorld);
}

// Una categoría y un producto, activos si el producto se publica; devuelve el id del producto.
async function productFor(db: DataSource, published: boolean): Promise<string> {
  const [categoryId, productId] = [randomUUID(), randomUUID()];
  const label = `cat-${categoryId}`;
  await db.query('INSERT INTO categories (id, name, slug, active) VALUES ($1, $2, $3, $4)', [
    ...[categoryId, label, label, published],
  ]);
  await db.query(
    'INSERT INTO products (id, category_id, name, slug, active) VALUES ($1, $2, $3, $4, $5)',
    [productId, categoryId, `Producto ${productId}`, `prod-${productId}`, published]
  );
  return productId;
}

const INSERT_VARIANT = `INSERT INTO product_variants (id, product_id, sku, size, price_cents, active)
  VALUES ($1, $2, $3, $4, $5, $6)`;

// Una variante con su stock; si está inactiva, el producto lleva otra activa (y así se publica).
async function addVariant(db: DataSource, spec: VariantSpec): Promise<string> {
  const productId = await productFor(db, spec.productPublished ?? true);
  const id = randomUUID();
  const active = spec.variantActive ?? true;
  await db.query(INSERT_VARIANT, [id, productId, `SKU-${id}`, '38', spec.priceCents, active]);
  if (!active) {
    const other = randomUUID();
    await db.query(INSERT_VARIANT, [other, productId, `SKU-${other}`, '39', spec.priceCents, true]);
  }
  await db.query('INSERT INTO stock_levels (variant_id, on_hand, reserved) VALUES ($1, $2, $3)', [
    ...[id, spec.onHand ?? 5, spec.reserved ?? 0],
  ]);
  return id;
}

// Precios y disponibilidad con SQL, y una sola consulta por llamada (sin N+1).
function catalogPricing(): void {
  catalogPricingContract('SQL + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    const pricing = moduleRef.get<CatalogPricingPort>(CATALOG_PRICING);
    return { pricing, addVariant: (spec) => addVariant(db, spec) };
  });

  it.each([1, 5])('una consulta por llamada con %i variantes', async (count) => {
    const db = moduleRef.get(DataSource);
    const ids = await Promise.all(
      Array.from({ length: count }, () => addVariant(db, { priceCents: 35000 }))
    );
    const query = vi.spyOn(db, 'query');
    const found = await moduleRef.get<CatalogPricingPort>(CATALOG_PRICING).price(ids);
    const queries = query.mock.calls.length;
    query.mockRestore();

    expect([found.size, queries]).toEqual([count, 1]);
  });
}

describe('Infraestructura de pedidos (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  cartsContract();
  ordersCreate();
  ordersModify();
  catalogPricing();
});

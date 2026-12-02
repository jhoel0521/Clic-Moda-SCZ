import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  RESERVATION_SETTINGS,
  type ReservationSettings,
} from '../../src/inventory/application/ports/inventory.ports.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import {
  CATALOG_PRICING,
  type CatalogPricingPort,
} from '../../src/orders/application/ports/catalog-pricing.port.js';
import {
  CUSTOMER_DIRECTORY,
  type CustomerDirectoryPort,
} from '../../src/orders/application/ports/customer-directory.port.js';
import {
  ORDER_SETTINGS,
  type OrderSettings,
} from '../../src/orders/application/ports/order-settings.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../../src/orders/application/ports/order-reservations.port.js';
import type { ReservationSnapshot } from '../../src/orders/domain/reservation-snapshot.js';
import {
  CARTS_REPOSITORY,
  type CartsRepository,
} from '../../src/orders/domain/carts.repository.port.js';
import {
  ORDERS_REPOSITORY,
  type OrdersRepository,
} from '../../src/orders/domain/orders.repository.port.js';
import { PollingSettleWaiter } from '../../src/orders/infrastructure/settle/polling-settle-waiter.js';
import { cartsRepositoryContract } from '../../src/orders/testing/carts-repository.contract.js';
import {
  catalogPricingContract,
  type VariantSpec,
} from '../../src/orders/testing/catalog-pricing.contract.js';
import { customerDirectoryContract } from '../../src/orders/testing/customer-directory.contract.js';
import { orderReservationsContract } from '../../src/orders/testing/order-reservations.contract.js';
import {
  ordersCreateContract,
  ordersGuardContract,
  ordersModifyContract,
  type OrdersWorld,
} from '../../src/orders/testing/orders-repository.contract.js';
import { insertReservation } from '../inventory/inventory-sql.js';
import { settleWaiterContract } from '../../src/orders/testing/settle-waiter.contract.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { FakeSleep } from '../../src/shared/testing/fake-sleep.js';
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

// La fila de `stock_reservations` de una reserva leída, sobre una variante real.
async function seedReservation(db: DataSource, holderRef: string, row: ReservationSnapshot) {
  const now = new Date();
  const reservation = StockReservation.restore({
    ...{ id: ReservationId.of(row.reservationId), holderRef: HolderRef.of(holderRef) },
    ...{ lineNo: row.lineNo, variantId: VariantId.of(await insertOrderVariant(db)), units: 1 },
    ...{ status: row.status, rejectReason: row.rejectReason, saleFailed: row.saleFailed },
    ...{ expireAttempts: 0, expireRetryAt: null, expiresAt: row.expiresAt },
    ...{ frozenUntil: row.frozenUntil, createdAt: now, updatedAt: now, resolvedAt: null },
  });
  await insertReservation(db, reservation);
}

// Las reservas del pedido por los casos de uso de inventario, con filas sembradas.
function orderReservations(): void {
  orderReservationsContract('inventario + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return {
      port: moduleRef.get<OrderReservationsPort>(ORDER_RESERVATIONS),
      holdSeconds: moduleRef.get<ReservationSettings>(RESERVATION_SETTINGS).confirmHoldSeconds,
      seed: async (holderRef, rows) => {
        for (const row of rows) await seedReservation(db, holderRef, row);
      },
    };
  });
}

// El registro de clientas por los casos de uso de `customers`.
function customerDirectory(): void {
  customerDirectoryContract('clientas + Postgres', async () => {
    await truncateAll(moduleRef.get(DataSource));
    return moduleRef.get<CustomerDirectoryPort>(CUSTOMER_DIRECTORY);
  });
}

// La espera sondea la fila en Postgres, con el reloj y la pausa de prueba.
function settleWaiter(): void {
  settleWaiterContract('PollingSettleWaiter + Postgres', async () => {
    const world = await ordersWorld();
    const clock = new FakeClock();
    const sleep = new FakeSleep(clock);
    const settings = moduleRef.get<OrderSettings>(ORDER_SETTINGS);
    const waiter = new PollingSettleWaiter(world.orders, clock, settings, sleep.sleep);
    return { ...world, waiter, clock, sleep };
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
  orderReservations();
  customerDirectory();
  settleWaiter();
});

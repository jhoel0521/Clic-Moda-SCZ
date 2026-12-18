import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { deskOrder } from '../../src/orders/testing/order-desk.reader.contract.js';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';
import { seedDeskOrder } from './orders-sql.js';

const MIGRATION = 'AddOrderDelivery1795200000002';
const NEW_COLUMNS = [
  ...['delivery_status', 'prepared_at', 'prepared_by'],
  ...['delivered_at', 'delivered_by', 'delivery_address'],
];

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

beforeEach(async () => {
  await truncateAll(db);
});

async function orderColumns(): Promise<string[]> {
  const rows: { column_name: string }[] = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'orders'`
  );
  return rows.map((row) => row.column_name);
}

// Un pedido sembrado con SQL, en el estado y la modalidad dados.
async function seed(status: 'RESERVED' | 'PAID', deliveryMode: 'DELIVERY' | 'PICKUP') {
  return (await seedDeskOrder(db, deskOrder({ status, deliveryMode }))).id;
}

// Un `UPDATE` suelto sobre el pedido; los valores van como parámetros desde `$2`.
const update = (id: string, set: string, ...values: unknown[]): Promise<unknown> =>
  db.query(`UPDATE orders SET ${set} WHERE id = $1`, [id, ...values]);

describe('migración de la entrega del pedido', () => {
  it('un pedido sembrado queda por preparar y sin datos de entrega', async () => {
    const id = await seed('PAID', 'DELIVERY');
    const [row] = await db.query(
      `SELECT delivery_status, prepared_at, prepared_by, delivered_at, delivered_by, delivery_address
       FROM orders WHERE id = $1`,
      [id]
    );

    expect(row).toEqual({
      ...{ delivery_status: 'PENDING', prepared_at: null, prepared_by: null },
      ...{ delivered_at: null, delivered_by: null, delivery_address: null },
    });
  });

  it('la columna del paso solo acepta sus cinco pasos', async () => {
    const id = await seed('PAID', 'PICKUP');

    // Con quién y cuándo lo preparó, así solo el valor del paso viola una restricción.
    const set = `delivery_status = 'LOST', prepared_at = now(), prepared_by = $2`;

    await expect(update(id, set, randomUUID())).rejects.toThrow('CK_orders_delivery_status');
  });
});

describe('DL «The database keeps the rule»', () => {
  it('un pedido que no está pagado no sale de «por preparar»', async () => {
    const id = await seed('RESERVED', 'PICKUP');
    const set = `delivery_status = 'PREPARED', prepared_at = now(), prepared_by = $2`;

    await expect(update(id, set, randomUUID())).rejects.toThrow('CK_orders_delivery_paid');
  });

  it('un pedido preparado lleva la hora y la persona', async () => {
    const id = await seed('PAID', 'PICKUP');

    await expect(update(id, `delivery_status = 'PREPARED'`)).rejects.toThrow(
      'CK_orders_delivery_prepared'
    );
  });

  it('un pedido entregado lleva la hora y la persona de la entrega', async () => {
    const id = await seed('PAID', 'PICKUP');
    const set = `delivery_status = 'DELIVERED', prepared_at = now(), prepared_by = $2,
      delivered_at = now()`;

    await expect(update(id, set, randomUUID())).rejects.toThrow('CK_orders_delivery_delivered');
  });
});

describe('DL «The database keeps the rule», dirección', () => {
  it('un pedido a domicilio no se prepara sin dirección', async () => {
    const id = await seed('PAID', 'DELIVERY');
    const set = `delivery_status = 'PREPARED', prepared_at = now(), prepared_by = $2`;

    await expect(update(id, set, randomUUID())).rejects.toThrow('CK_orders_delivery_ready_address');
  });

  it('un pedido de recojo no guarda dirección', async () => {
    const id = await seed('PAID', 'PICKUP');

    await expect(update(id, `delivery_address = $2`, 'Calle Sucre 123')).rejects.toThrow(
      'CK_orders_delivery_address'
    );
  });

  it('un pedido a domicilio con dirección sí se prepara y se entrega', async () => {
    const id = await seed('PAID', 'DELIVERY');
    const by = randomUUID();
    const set = `delivery_address = 'Calle Sucre 123', delivery_status = 'DELIVERED',
      prepared_at = now(), prepared_by = $2, delivered_at = now(), delivered_by = $2`;
    await update(id, set, by);
    const [row] = await db.query('SELECT delivery_status FROM orders WHERE id = $1', [id]);

    expect(row.delivery_status).toBe('DELIVERED');
  });
});

describe('reversión de la migración de entrega', () => {
  it('se deshace sin las columnas nuevas y se rehace', async () => {
    await undoUntil(db, MIGRATION);
    const without = await orderColumns();
    await restoreMigrations(db);
    const withAgain = await orderColumns();

    expect(without.filter((name) => NEW_COLUMNS.includes(name))).toEqual([]);
    expect(withAgain).toEqual(expect.arrayContaining(NEW_COLUMNS));
  });
});

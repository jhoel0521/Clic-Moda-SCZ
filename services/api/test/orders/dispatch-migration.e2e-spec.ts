import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import {
  deskOrder,
  type DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';
import { insertCustomer, seedDeskOrder, testLinkCode } from './orders-sql.js';

const MIGRATION = 'ExtendOrderDispatch1795700000001';
const NEW_COLUMNS = [
  ...['sent_at', 'sent_by', 'pickup_at', 'problem_at', 'problem_by', 'returned_at', 'returned_by'],
  ...['delivery_city', 'recipient_phone', 'tracking', 'warehouse_note', 'problem_note'],
  ...['return_note', 'problem_kind', 'return_reason', 'returned_lines'],
];
const CHANGED_CHECKS = ['mode', 'status', 'prepared', 'ready_address'];
const KEPT_CHECKS = ['paid', 'address', 'delivered'];
const SCRATCH = 'original_checks_scratch';

const PAID_AT = new Date('2026-12-01T09:00:00.000Z');
// Con milisegundo: «volver un paso» compara la hora exacta, así que la copia a `order_delivery_log`
// no puede redondearla.
const PREPARED_AT = new Date('2026-12-01T10:00:00.123Z');
const DELIVERED_AT = new Date('2026-12-01T11:30:45.987Z');

type Mode = 'DELIVERY' | 'PICKUP' | 'TERMINAL';
interface LogRow {
  order_id: string;
  kind: string;
  detail: string | null;
  done_by: string;
  done_at: Date;
}
interface OrderRow {
  id: string;
  delivery_status: string;
  delivery_mode: string;
  delivery_city: string | null;
  delivery_address: string | null;
}

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await db.query(`DROP TABLE IF EXISTS "${SCRATCH}"`);
  await restoreMigrations(db);
  await db.destroy();
});

beforeEach(async () => {
  await db.query(`DROP TABLE IF EXISTS "${SCRATCH}"`);
  await restoreMigrations(db);
  await truncateAll(db);
});

async function columnsOf(table: string): Promise<string[]> {
  const rows: { column_name: string }[] = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
    [table]
  );
  return rows.map((row) => row.column_name);
}

// Un `UPDATE` suelto sobre el pedido; los valores van como parámetros desde `$2`.
const update = (id: string, set: string, ...values: unknown[]): Promise<unknown> =>
  db.query(`UPDATE orders SET ${set} WHERE id = $1`, [id, ...values]);

// Lo que `seedDeskOrder` siembra además de lo que declara `DeskOrderSpec` (sus columnas de entrega).
type Extra = Partial<DeskOrderSpec> & { deliveryCity?: string };

// Un pedido pagado, sembrado con SQL en la modalidad dada. Lo que no se fije queda por preparar.
async function seedPaid(mode: Mode, extra: Extra = {}): Promise<{ id: string; number: number }> {
  const base = deskOrder({ status: 'PAID', paidAt: PAID_AT, deliveryMode: mode });
  const spec = { ...base, ...extra };
  return seedDeskOrder(db, spec);
}

// Un pedido a domicilio ya en camino.
const ON_THE_ROAD: Extra = { deliveryStatus: 'SENT', deliveryAddress: 'Calle Sucre 123' };

const CLOSE = `delivery_status = 'RETURNED', returned_at = now(), returned_by = $2,
  return_reason = 'NOT_DELIVERED', returned_lines = '{}'`;

describe('OD «The database keeps the rule»: lo que ahora acepta', () => {
  it('guarda uno en camino, uno por terminal y uno cerrado con devolución desde «por preparar»', async () => {
    const sent = await seedPaid('DELIVERY', ON_THE_ROAD);
    const terminal = await seedPaid('TERMINAL', { deliveryCity: 'Tarija' });
    const returned = await seedPaid('PICKUP');
    await update(returned.id, CLOSE, randomUUID());

    const rows: OrderRow[] = await db.query(
      `SELECT id, delivery_status, delivery_mode, delivery_city FROM orders ORDER BY number`
    );
    expect(rows.map((row) => row.id)).toEqual([sent.id, terminal.id, returned.id]);
    expect(rows.map((row) => row.delivery_status)).toEqual(['SENT', 'PENDING', 'RETURNED']);
    expect(rows[1]).toMatchObject({ delivery_mode: 'TERMINAL', delivery_city: 'Tarija' });
  });

  it('la columna del paso solo acepta sus cinco pasos', async () => {
    const { id } = await seedPaid('PICKUP');
    const set = `delivery_status = 'LOST', prepared_at = now(), prepared_by = $2`;

    await expect(update(id, set, randomUUID())).rejects.toThrow('CK_orders_delivery_status');
  });

  it('la modalidad solo acepta sus tres valores', async () => {
    const { id } = await seedPaid('PICKUP');

    await expect(update(id, `delivery_mode = 'BUS'`)).rejects.toThrow('CK_orders_delivery_mode');
  });
});

const WHO = 'prepared_at = now(), prepared_by = gen_random_uuid()';
const SENT_BY = 'sent_at = now(), sent_by = gen_random_uuid()';
const PICKUP_SENT = `delivery_status = 'SENT', ${WHO}, ${SENT_BY}`;
const SENT_WITHOUT_TIME = `delivery_status = 'SENT', ${WHO}, delivery_address = 'Calle Sucre 123'`;

describe('OD «The database keeps the rule»: lo que rechaza', () => {
  it.each<[string, Mode, string, string]>([
    ['un recojo en camino', 'PICKUP', PICKUP_SENT, 'sent'],
    ['uno en camino sin su hora', 'DELIVERY', SENT_WITHOUT_TIME, 'sent'],
    ['una ciudad sin terminal', 'PICKUP', `delivery_city = 'Tarija'`, 'terminal'],
    ['una terminal sin ciudad', 'TERMINAL', 'delivery_city = NULL', 'terminal'],
    ['una cita a domicilio', 'DELIVERY', 'pickup_at = now()', 'pickup_at'],
    ['una guía por preparar', 'DELIVERY', `tracking = 'GUIA-1'`, 'tracking'],
    ['un problema sin hora', 'PICKUP', `problem_kind = 'PAIR_MISSING'`, 'problem'],
    ['un cierre sin sus datos', 'PICKUP', `delivery_status = 'RETURNED'`, 'returned'],
    ['un motivo sin cierre', 'PICKUP', `return_reason = 'OTHER'`, 'returned'],
  ])('rechaza %s', async (_name, mode, set, check) => {
    const { id } = await seedPaid(mode);

    await expect(update(id, set)).rejects.toThrow(`CK_orders_delivery_${check}`);
  });
});

describe('OD «The database keeps the rule»: «Otro» lleva su nota', () => {
  it('un problema «Otro» lleva su nota y no vale con el pedido entregado', async () => {
    const { id } = await seedPaid('PICKUP');
    const set = `problem_kind = 'OTHER', problem_at = now(), problem_by = $2`;
    await expect(update(id, set, randomUUID())).rejects.toThrow('CK_orders_delivery_problem');

    await update(id, `${set}, problem_note = 'No contesta'`, randomUUID());
    const delivered = `delivery_status = 'DELIVERED', ${WHO}, delivered_at = now(),
      delivered_by = gen_random_uuid()`;
    await expect(update(id, delivered)).rejects.toThrow('CK_orders_delivery_problem');
  });

  it('un cierre «Otro» lleva su nota', async () => {
    const { id } = await seedPaid('PICKUP');
    const set = CLOSE.replace(`'NOT_DELIVERED'`, `'OTHER'`);

    await expect(update(id, set, randomUUID())).rejects.toThrow('CK_orders_delivery_returned');
    await update(id, `${set}, return_note = 'Cambió de idea'`, randomUUID());
  });
});

const BEFORE_SQL = `
  INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
    idempotency_key, request_hash, link_code, paid_at, delivery_status, prepared_at, prepared_by,
    delivered_at, delivered_by, delivery_address)
  VALUES ($1, $2, 'STAFF', 'PAID', 'DELIVERY', 1, $3, $4, repeat('a', 64), $5, $3, $6, $7, $8,
    $9, $10, 'Calle Sucre 123')`;

// Dos pedidos con el esquema de antes: uno «preparado» y otro «entregado» (con horas con milisegundo).
async function seedBefore(preparer: string, deliverer: string) {
  const customer = await insertCustomer(db);
  const [prepared, delivered] = [randomUUID(), randomUUID()];
  const common = (id: string) => [id, customer, PAID_AT, randomUUID(), testLinkCode()];
  const preparedValues = ['PREPARED', PREPARED_AT, preparer, null, null];
  const deliveredValues = ['DELIVERED', PREPARED_AT, preparer, DELIVERED_AT, deliverer];
  await db.query(BEFORE_SQL, [...common(prepared), ...preparedValues]);
  await db.query(BEFORE_SQL, [...common(delivered), ...deliveredValues]);
  return { prepared, delivered };
}

describe('OD «Each order keeps its delivery history»: pedidos de antes', () => {
  it('un «preparado» y un «entregado» sembrados antes de subir tienen sus entradas con hora y persona', async () => {
    await undoUntil(db, MIGRATION);
    const [preparer, deliverer] = [randomUUID(), randomUUID()];
    const ids = await seedBefore(preparer, deliverer);
    await restoreMigrations(db);

    const rows: LogRow[] = await db.query(
      `SELECT order_id, kind, detail, done_by, done_at FROM order_delivery_log ORDER BY id`
    );
    const prepared = rows.filter((row) => row.order_id === ids.prepared);
    const delivered = rows.filter((row) => row.order_id === ids.delivered);
    expect(prepared.map((row) => row.kind)).toEqual(['PREPARED']);
    expect(delivered.map((row) => row.kind)).toEqual(['PREPARED', 'DELIVERED']);
    expect([prepared[0].done_by, prepared[0].done_at.getTime()]).toEqual([
      ...[preparer, PREPARED_AT.getTime()],
    ]);
    expect(delivered[1]).toMatchObject({ detail: null, done_by: deliverer });
    expect(delivered[1].done_at.getTime()).toBe(DELIVERED_AT.getTime());
  });

  it('un pedido que nunca avanzó no tiene entradas', async () => {
    await seedPaid('PICKUP');

    expect(await db.query('SELECT 1 FROM order_delivery_log')).toEqual([]);
  });
});

// Con el esquema nuevo: uno por terminal, uno cerrado con devolución desde «por preparar» y uno en
// camino. Devuelve sus ids en el orden de su número.
async function seedAfter() {
  const terminal = await seedPaid('TERMINAL', { deliveryCity: 'Tarija' });
  const returned = await seedPaid('DELIVERY');
  await update(returned.id, CLOSE, randomUUID());
  const sent = await seedPaid('DELIVERY', ON_THE_ROAD);
  return { returned: returned.id, all: [terminal.id, returned.id, sent.id] };
}

describe('reversión de la migración del despacho', () => {
  it('no pierde ningún pedido y los deja con los pasos y la dirección de antes', async () => {
    const ids = await seedAfter();
    await undoUntil(db, MIGRATION);

    const rows: OrderRow[] = await db.query(
      `SELECT id, delivery_status, delivery_mode, delivery_address FROM orders ORDER BY number`
    );
    expect(rows.map((row) => row.id)).toEqual(ids.all);
    expect(rows.map((row) => row.delivery_status)).toEqual(['PENDING', 'DELIVERED', 'PREPARED']);
    expect(rows.map((row) => row.delivery_mode)).toEqual(['DELIVERY', 'DELIVERY', 'DELIVERY']);
    expect(rows.map((row) => row.delivery_address)).toEqual([
      ...['Terminal · Tarija', 'Sin dirección', 'Calle Sucre 123'],
    ]);
  });
});

describe('reversión de un cierre con devolución', () => {
  it('el cerrado con devolución queda entregado con la hora y la persona del cierre', async () => {
    const ids = await seedAfter();
    const [closed] = await db.query(`SELECT returned_at, returned_by FROM orders WHERE id = $1`, [
      ids.returned,
    ]);
    await undoUntil(db, MIGRATION);
    const [row] = await db.query(
      `SELECT prepared_at, prepared_by, delivered_at, delivered_by FROM orders WHERE id = $1`,
      [ids.returned]
    );

    expect([row.delivered_at, row.delivered_by]).toEqual([closed.returned_at, closed.returned_by]);
    expect([row.prepared_at, row.prepared_by]).toEqual([closed.returned_at, closed.returned_by]);
  });
});

describe('bajar y volver a subir la migración del despacho', () => {
  it('se deshace sin las columnas ni la tabla nuevas y se rehace', async () => {
    await undoUntil(db, MIGRATION);
    const without = await columnsOf('orders');
    const logWithout = await columnsOf('order_delivery_log');
    await restoreMigrations(db);

    expect(without.filter((name) => NEW_COLUMNS.includes(name))).toEqual([]);
    expect(logWithout).toEqual([]);
    expect(await columnsOf('orders')).toEqual(expect.arrayContaining(NEW_COLUMNS));
    expect(await columnsOf('order_delivery_log')).toEqual(
      expect.arrayContaining(['id', 'order_id', 'kind', 'detail', 'done_by', 'done_at'])
    );
  });

  it('volver a subir acepta los pedidos que quedaron al bajar', async () => {
    await seedAfter();
    await undoUntil(db, MIGRATION);
    await restoreMigrations(db);

    const [orders] = await db.query(`SELECT count(*)::int AS n FROM orders`);
    const [log] = await db.query(`SELECT count(*)::int AS n FROM order_delivery_log`);
    expect([orders.n, log.n > 0]).toEqual([3, true]);
  });
});

// El texto de cada `CHECK CK_orders_delivery_<nombre>` de una tabla, por nombre.
async function definitions(table: string): Promise<Record<string, string>> {
  const rows: { conname: string; def: string }[] = await db.query(
    `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
     WHERE conrelid = $1::regclass AND conname LIKE 'CK_orders_delivery_%'`,
    [table]
  );
  const named = rows.map((row) => [row.conname.replace('CK_orders_delivery_', ''), row.def]);
  return Object.fromEntries(named);
}

// Una tabla que nace con los textos de antes (copiados de `CreateOrders1794900000003` y
// `AddOrderDelivery1795200000002`) y las mismas columnas que esos `CHECK` leen.
const ORIGINAL_TABLE = `CREATE TABLE "${SCRATCH}" (
  delivery_status varchar(10), delivery_mode varchar(8), prepared_at timestamptz,
  prepared_by uuid, delivery_address varchar(300),
  CONSTRAINT "CK_orders_delivery_mode" CHECK ("delivery_mode" IN ('DELIVERY','PICKUP')),
  CONSTRAINT "CK_orders_delivery_status"
    CHECK ("delivery_status" IN ('PENDING','PREPARED','DELIVERED')),
  CONSTRAINT "CK_orders_delivery_prepared"
    CHECK ("delivery_status" = 'PENDING' OR ("prepared_at" IS NOT NULL AND "prepared_by" IS NOT NULL)),
  CONSTRAINT "CK_orders_delivery_ready_address"
    CHECK ("delivery_status" = 'PENDING' OR "delivery_mode" = 'PICKUP' OR "delivery_address" IS NOT NULL))`;

describe('la reversa deja los CHECK con su texto original', () => {
  it('los cuatro son iguales a los de una tabla que nace con los textos de antes', async () => {
    await db.query(ORIGINAL_TABLE);
    const original = await definitions(SCRATCH);
    await undoUntil(db, MIGRATION);
    const reverted = await definitions('orders');

    for (const name of CHANGED_CHECKS) expect(reverted[name]).toBe(original[name]);
    expect(Object.keys(reverted).sort()).toEqual([...CHANGED_CHECKS, ...KEPT_CHECKS].sort());
  });
});

describe('índices y cascada de la migración del despacho', () => {
  it('crea el del historial y el parcial de los pedidos abiertos', async () => {
    const rows: { indexname: string; indexdef: string }[] = await db.query(
      `SELECT indexname, indexdef FROM pg_indexes
       WHERE indexname IN ('IDX_order_delivery_log_order', 'IDX_orders_dispatch_open')`
    );
    const byName = Object.fromEntries(rows.map((row) => [row.indexname, row.indexdef]));

    expect(byName['IDX_order_delivery_log_order']).toContain('(order_id, done_at, id)');
    expect(byName['IDX_orders_dispatch_open']).toContain('paid_at DESC, number DESC');
    expect(byName['IDX_orders_dispatch_open']).toContain('WHERE');
  });

  it('borrar un pedido borra su historial', async () => {
    const { id } = await seedPaid('PICKUP');
    await db.query(
      `INSERT INTO order_delivery_log (order_id, kind, done_by, done_at)
       VALUES ($1, 'PREPARED', $2, now())`,
      [id, randomUUID()]
    );
    // Como el borrado por plazo: las líneas primero (su clave hacia el pedido es RESTRICT).
    await db.query('DELETE FROM order_lines WHERE order_id = $1', [id]);
    await db.query('DELETE FROM orders WHERE id = $1', [id]);

    expect(await db.query('SELECT 1 FROM order_delivery_log')).toEqual([]);
  });
});

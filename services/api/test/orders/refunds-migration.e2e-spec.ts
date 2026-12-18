import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type {
  RefundKind,
  RefundMethod,
  RefundStatus,
} from '../../src/orders/domain/value-objects/refund-values.js';
import {
  at,
  deskOrder,
  type DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';
import { insertDeliveryLog, insertRefund, seedDeskOrder, type RefundSeed } from './orders-sql.js';

// La migración de las devoluciones (order-refunds D6): cada `CHECK`, el borrado en cascada, el relleno
// de los pedidos de antes y la reversa.
const MIGRATION = 'AddOrderRefunds1795800000001';
const LINE = {
  ...{ sku: 'SAN-37', productName: 'Sandalia', units: 1, priceCents: 28000 },
  status: 'SOLD' as const,
};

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

// Un pedido sembrado con SQL; sin más, pagado y por preparar, de una línea de Bs 280,00.
const seedOrder = (over: Partial<DeskOrderSpec> = {}) =>
  seedDeskOrder(db, deskOrder({ status: 'PAID', paidAt: at(0), deliveryMode: 'PICKUP', ...over }));

// Una devolución número 1 en un pedido pagado nuevo; devuelve el id del pedido.
async function refundIn(seed: Partial<RefundSeed>): Promise<string> {
  const { id } = await seedOrder();
  await insertRefund(db, { orderId: id, no: 1, ...seed });
  return id;
}

const update = (orderId: string, set: string): Promise<unknown> =>
  db.query(`UPDATE order_refunds SET ${set} WHERE order_id = $1`, [orderId]);

const ck = (name: string): string => `CK_order_refunds_${name}`;

// Un valor que la API nunca manda, para ver que la base también lo rechaza.
const unknownKind = 'GIFT' as string as RefundKind;
const unknownStatus = 'LOST' as string as RefundStatus;
const unknownMethod = 'BITCOIN' as string as RefundMethod;
const DONE = 'DONE' as const;

describe('OR «The database keeps the rule»: al guardar', () => {
  it.each<[string, Partial<RefundSeed>, string]>([
    ['un monto de 0', { amountCents: 0 }, 'amount'],
    ['un motivo que no existe', { kind: unknownKind }, 'kind'],
    ['un estado que no existe', { status: unknownStatus }, 'state'],
    ['un medio que no existe', { status: DONE, method: unknownMethod }, 'state'],
    ['una DONE que devuelve más que su monto', { status: DONE, returnedCents: 10001 }, 'state'],
    ['una DONE con menos y sin nota', { status: DONE, returnedCents: 5000 }, 'state'],
    [
      'una DONE con menos y la nota en blanco',
      { status: DONE, returnedCents: 1, doneNote: ' ' },
      'state',
    ],
    ['una VOID con la nota en blanco', { status: 'VOID', voidNote: '   ' }, 'state'],
    ['una EXTRA sin nota', { kind: 'EXTRA', note: null }, 'extra'],
    ['una EXTRA con la nota en blanco', { kind: 'EXTRA', note: '  ' }, 'extra'],
    ['una PAIRS sin quién la abrió', { kind: 'PAIRS', openedBy: null }, 'opened_by'],
    ['un número 0', { no: 0 }, 'no'],
  ])('rechaza %s', async (_name, seed, check) => {
    await expect(refundIn(seed)).rejects.toThrow(ck(check));
  });
});

describe('OR «The database keeps the rule»: al cambiar una devolución', () => {
  it.each<[string, RefundSeed['status'], string]>([
    ['una DONE sin monto devuelto', 'DONE', 'returned_cents = NULL'],
    ['una DONE sin medio', 'DONE', 'method = NULL'],
    ['una DONE sin persona', 'DONE', 'done_by = NULL'],
    ['una DONE sin hora', 'DONE', 'done_at = NULL'],
    ['una DONE sin key', 'DONE', 'last_key = NULL'],
    ['una DONE que devuelve 0', 'DONE', `returned_cents = 0, done_note = 'Rebaja'`],
    ['una DONE con datos de quitar', 'DONE', `void_note = 'Nada'`],
    ['una VOID con la nota nula', 'VOID', 'void_note = NULL'],
    ['una VOID sin hora', 'VOID', 'voided_at = NULL'],
    ['una VOID sin persona', 'VOID', 'voided_by = NULL'],
    ['una VOID sin key', 'VOID', 'last_key = NULL'],
    ['una VOID con lo devuelto', 'VOID', 'returned_cents = 100'],
    ['una DUE con hora de devolución', 'DUE', 'done_at = now()'],
    ['una DUE quitada a medias', 'DUE', 'voided_by = gen_random_uuid()'],
  ])('rechaza %s', async (_name, status, set) => {
    const id = await refundIn({ status });

    await expect(update(id, set)).rejects.toThrow(ck('state'));
  });
});

describe('OR «The database keeps the rule»: lo que acepta', () => {
  it('una UNUSED sin persona, una DONE con menos y su nota, y una DUE con la key de antes', async () => {
    const { id } = await seedOrder();
    await insertRefund(db, { orderId: id, no: 1, kind: 'UNUSED', openedBy: null });
    const less = { status: 'DONE' as const, returnedCents: 5000, doneNote: 'Rebaja del chat' };
    await insertRefund(db, { orderId: id, no: 2, ...less });
    await insertRefund(db, { orderId: id, no: 3, lastKey: randomUUID() });

    const rows = await db.query('SELECT refund_no FROM order_refunds WHERE order_id = $1', [id]);
    expect(rows).toHaveLength(3);
  });

  it('una línea apartada necesita al menos un par y una línea del pedido', async () => {
    const { id } = await seedOrder();
    const pairs = { orderId: id, kind: 'PAIRS' as const, amountCents: 28000 };
    const empty = { ...pairs, no: 1, lines: [{ lineNo: 1, units: 0, restock: false }] };
    await expect(insertRefund(db, empty)).rejects.toThrow('CK_order_refund_lines_units');

    const missing = { ...pairs, no: 2, lines: [{ lineNo: 9, units: 1, restock: false }] };
    await expect(insertRefund(db, missing)).rejects.toThrow('FK_order_refund_lines_line');
  });
});

describe('borrado en cascada de las devoluciones', () => {
  it('borrar las líneas y después el pedido, como el borrado por plazo, no deja filas', async () => {
    const { id } = await seedOrder({ lines: [LINE, { ...LINE, sku: 'BOT-38' }] });
    const lines = [{ lineNo: 1, units: 1, restock: true }];
    await insertRefund(db, { orderId: id, no: 1, kind: 'PAIRS', amountCents: 28000, lines });
    await insertRefund(db, { orderId: id, no: 2 });

    await db.query('DELETE FROM order_lines WHERE order_id = $1', [id]);
    const [left] = await db.query('SELECT count(*)::int AS n FROM order_refund_lines');
    await db.query('DELETE FROM orders WHERE id = $1', [id]);
    const [refunds] = await db.query('SELECT count(*)::int AS n FROM order_refunds');

    expect([left.n, refunds.n]).toEqual([0, 0]);
  });
});

// Un pedido con el esquema de antes; con `claimedBy`, la persona que anotó el pago.
async function seedBefore(over: Partial<DeskOrderSpec>, claimedBy?: string): Promise<string> {
  const { id } = await seedOrder({ paidAt: undefined, ...over });
  if (claimedBy) {
    await db.query('UPDATE orders SET payment_claimed_by = $2 WHERE id = $1', [id, claimedBy]);
  }
  return id;
}

// Cerrado con el pago anotado y ese motivo de atención, en el minuto 1.
const claimed = (
  status: 'CANCELLED' | 'REJECTED' | 'EXPIRED',
  attentionReason: DeskOrderSpec['attentionReason']
): Partial<DeskOrderSpec> => ({
  ...{ status, attentionReason },
  ...{ paymentClaimedAt: at(5), createdAt: at(1) },
});

interface RefundRow {
  order_id: string;
  refund_no: number;
  kind: string;
  status: string;
  amount_cents: number;
  opened_at: Date;
  opened_by: string | null;
}

const refundRows = (): Promise<RefundRow[]> =>
  db.query(`SELECT order_id, refund_no, kind, status, amount_cents, opened_at, opened_by
    FROM order_refunds ORDER BY amount_cents, order_id`);

// Los pedidos de antes: los que deben su dinero y los que no.
async function seedOrdersFromBefore(person: string) {
  const owed = await seedBefore(claimed('CANCELLED', 'CANCELLED_WITH_PAYMENT'), person);
  const late = await seedBefore(claimed('CANCELLED', 'SALE_AFTER_CLOSE'));
  const twoLines = [LINE, { ...LINE, sku: 'BOT-38', units: 2 }];
  const rejectedSpec = { ...claimed('REJECTED', 'PAYMENT_ON_CLOSED_ORDER'), lines: twoLines };
  const rejected = await seedBefore(rejectedSpec);
  await seedBefore({ status: 'CANCELLED', createdAt: at(1) });
  await seedOrder({ deliveryStatus: 'RETURNED', returnedAt: at(9) });
  await seedBefore(claimed('EXPIRED', 'SALE_AFTER_CLOSE'));
  await seedBefore({ ...claimed('CANCELLED', 'CANCELLED_WITH_PAYMENT'), lines: [] });
  return { owed, late, rejected };
}

describe('OR «Orders closed before this change owe their money»', () => {
  it('OR «Orders from before»: solo los cancelados o rechazados con el pago deben su total', async () => {
    await undoUntil(db, MIGRATION);
    const person = randomUUID();
    const ids = await seedOrdersFromBefore(person);
    await restoreMigrations(db);

    const rows = await refundRows();
    const byOrder = new Map(rows.map((r) => [r.order_id, r]));
    const shape = (r: RefundRow) => [r.refund_no, r.kind, r.status, r.amount_cents];
    expect(new Map(rows.map((r) => [r.order_id, shape(r)]))).toEqual(
      new Map([
        [ids.owed, [1, 'UNUSED', 'DUE', 28000]],
        [ids.late, [1, 'UNUSED', 'DUE', 28000]],
        [ids.rejected, [1, 'UNUSED', 'DUE', 84000]],
      ])
    );
    expect(byOrder.get(ids.owed)).toMatchObject({ opened_at: at(1), opened_by: person });
    expect(byOrder.get(ids.late)?.opened_by).toBeNull();
  });
});

describe('OR «Orders closed before this change owe their money»: el historial', () => {
  it('el relleno anota REFUND_DUE solo si se sabe quién anotó el pago', async () => {
    await undoUntil(db, MIGRATION);
    const person = randomUUID();
    const ids = await seedOrdersFromBefore(person);
    await restoreMigrations(db);

    const log = await db.query(
      `SELECT order_id, detail, done_by, done_at FROM order_delivery_log WHERE kind = 'REFUND_DUE'`
    );
    expect(log).toEqual([
      { order_id: ids.owed, detail: 'UNUSED 28000', done_by: person, done_at: at(1) },
    ]);
  });
});

// Registra con SQL la `UNUSED` de un pedido y cierra su caso, como lo hace la API.
async function registerUnused(orderId: string): Promise<void> {
  await update(
    orderId,
    `status = 'DONE', returned_cents = amount_cents, method = 'QR', done_at = now(),
     done_by = gen_random_uuid(), last_key = gen_random_uuid()`
  );
  await db.query('UPDATE orders SET attention_reason = NULL WHERE id = $1', [orderId]);
}

describe('deshacer y volver a aplicar la migración de las devoluciones', () => {
  it('OR «Up again after going back»: el pedido sigue, sin caso y sin otra devolución', async () => {
    await undoUntil(db, MIGRATION);
    const id = await seedBefore(claimed('CANCELLED', 'CANCELLED_WITH_PAYMENT'), randomUUID());
    await restoreMigrations(db);
    await registerUnused(id);

    await undoUntil(db, MIGRATION);
    await restoreMigrations(db);

    const [order] = await db.query('SELECT status, attention_reason FROM orders WHERE id = $1', [
      id,
    ]);
    expect(order).toEqual({ status: 'CANCELLED', attention_reason: null });
    expect(await refundRows()).toEqual([]);
  });
});

describe('deshacer la migración de las devoluciones', () => {
  it('borra las anotaciones REFUND_* y las dos tablas, y deja las demás anotaciones', async () => {
    const id = await refundIn({});
    const entry = { orderId: id, by: randomUUID(), at: at(10) };
    await insertDeliveryLog(db, { ...entry, kind: 'PREPARED' });
    for (const kind of ['REFUND_DUE', 'REFUND_DONE', 'REFUND_BACK', 'REFUND_VOID'] as const) {
      await insertDeliveryLog(db, { ...entry, kind, detail: 'QR 10000' });
    }

    await undoUntil(db, MIGRATION);

    const kinds = await db.query('SELECT kind FROM order_delivery_log WHERE order_id = $1', [id]);
    const tables = await db.query(
      `SELECT tablename FROM pg_tables WHERE tablename IN ('order_refunds', 'order_refund_lines')`
    );
    expect([kinds, tables]).toEqual([[{ kind: 'PREPARED' }], []]);
    expect(await db.query('SELECT 1 FROM orders WHERE id = $1', [id])).toHaveLength(1);
  });
});

describe('índice de las devoluciones por devolver', () => {
  it('es parcial, sobre las DUE, por hora de apertura y pedido', async () => {
    const [row] = await db.query(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'IDX_order_refunds_due'`
    );

    expect(row.indexdef).toContain('(opened_at, order_id)');
    expect(row.indexdef).toContain('WHERE');
  });
});

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  at,
  deskOrder,
  type DeskLineSpec,
  type DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { insertRefund, seedDeskOrder } from './orders-sql.js';

const ROUNDS = 20;
const ROUND_TIMEOUT = 120_000;
const DONE_AT = at(30);

const pair = (sku: string): DeskLineSpec => ({
  ...{ sku, productName: `Producto ${sku}`, units: 1 },
  ...{ priceCents: 28000, status: 'SOLD' as const },
});

let app: INestApplication<App>;
let tokens: StaffTokens;
let atencionId: string;

beforeAll(async () => {
  app = await startApp();
  tokens = await seedTokens(app);
  atencionId = (await call(app, 'get', '/auth/me', tokens.atencion)).body.id;
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const post = (id: string, tail: string, token: string, body?: object) =>
  call(app, 'post', `/orders/${id}/${tail}`, token, body);

// Los `kind` del historial del pedido, ordenados: dos peticiones a la vez no fijan su orden.
async function logOf(id: string): Promise<string[]> {
  const sql = 'SELECT kind FROM order_delivery_log WHERE order_id = $1';
  const rows: { kind: string }[] = await db().query(sql, [id]);
  return rows.map((row) => row.kind).sort();
}

async function eventsOf(id: string, type: string): Promise<number> {
  const sql = 'SELECT count(*)::int AS n FROM domain_events WHERE aggregate_id = $1 AND type = $2';
  return (await db().query(sql, [id, type]))[0].n;
}

async function refundsOf(id: string) {
  const sql = `SELECT refund_no, kind, status, amount_cents, done_by FROM order_refunds
               WHERE order_id = $1 ORDER BY refund_no`;
  return db().query(sql, [id]);
}

// Los pares apartados por línea con las devoluciones vivas (sin las `VOID`).
async function unitsOutByLine(id: string): Promise<{ line_no: number; units: number }[]> {
  const sql = `SELECT l.line_no, sum(l.units)::int AS units FROM order_refund_lines l
               JOIN order_refunds r ON r.order_id = l.order_id AND r.refund_no = l.refund_no
               WHERE l.order_id = $1 AND r.status <> 'VOID' GROUP BY l.line_no ORDER BY l.line_no`;
  return db().query(sql, [id]);
}

// Un pedido `PAID` de recojo, por preparar salvo lo que diga la prueba; devuelve su id.
async function seed(over: Partial<DeskOrderSpec> = {}): Promise<string> {
  const base = { status: 'PAID' as const, deliveryMode: 'PICKUP' as const, paidAt: at(0) };
  return (await seedDeskOrder(db(), deskOrder({ ...base, ...over }))).id;
}

const twoPairs = (over: Partial<DeskOrderSpec> = {}) =>
  seed({ lines: [pair('SAN-37'), pair('BOT-38')], ...over });

// Un pedido con la devolución 1 `EXTRA` de 10000 por devolver.
const withDue = () => seed({ refunds: [{ status: 'DUE', amountCents: 10000, openedAt: at(1) }] });

// Un pedido con la devolución 1 `EXTRA` de 10000 ya registrada por QR a `DONE_AT` con la `key` dada.
async function withDone(key: string): Promise<string> {
  const id = await seed();
  const done = { status: 'DONE' as const, method: 'QR' as const, at: DONE_AT, lastKey: key };
  await insertRefund(db(), { orderId: id, no: 1, amountCents: 10000, openedAt: at(1), ...done });
  return id;
}

async function repeat(round: () => Promise<void>): Promise<void> {
  for (let n = 0; n < ROUNDS; n++) await round();
}

const settleBody = () => ({ amountCents: 10000, method: 'QR', key: randomUUID() });

// Una recibe 200 y la otra 409 `ORDER_REFUND_CONFLICT`; queda un solo registro, el de quien ganó.
async function oneSettleWins(id: string, first: string, second: string): Promise<void> {
  const both = await Promise.all([
    post(id, 'refunds/1/done', first, settleBody()),
    post(id, 'refunds/1/done', second, settleBody()),
  ]);

  expect(both.map((res) => res.status).sort()).toEqual([200, 409]);
  const loser = both.find((res) => res.status === 409);
  expect(loser?.body.error).toBe('ORDER_REFUND_CONFLICT');
  const winner = both.find((res) => res.status === 200);
  const [refund] = await refundsOf(id);
  expect(refund).toMatchObject({ status: 'DONE', done_by: winner?.body.refunds[0].doneBy });
  expect(await logOf(id)).toEqual(['REFUND_DONE']);
}

async function bothGaveMoneyBack(): Promise<void> {
  await oneSettleWins(await withDue(), tokens.atencion, tokens.gerente);
}

async function sameAccountTwoPhones(): Promise<void> {
  const id = await withDue();
  await oneSettleWins(id, tokens.atencion, tokens.atencion);
  expect((await refundsOf(id))[0].done_by).toBe(atencionId);
}

// OR «Two people at once»: la misma devolución número 1, abierta por dos personas.
async function twoPeopleOpen(): Promise<void> {
  const id = await seed();
  const body = { no: 1, kind: 'EXTRA', amountCents: 5000, note: 'Pagó dos veces' };

  const both = await Promise.all([
    post(id, 'refunds', tokens.atencion, body),
    post(id, 'refunds', tokens.gerente, body),
  ]);

  expect(both.map((res) => res.status).sort()).toEqual([200, 409]);
  expect(both.find((res) => res.status === 409)?.body.error).toBe('ORDER_REFUND_CONFLICT');
  expect(await refundsOf(id)).toHaveLength(1);
  expect(await logOf(id)).toEqual(['REFUND_DUE']);
}

// Apartar el par 2 y cerrar devolviendo el par 1, a la vez sobre un paquete listo. Si gana el
// cierre, su `RETURN` ya ocupa el número 1 y la `PAIRS` recibe 409 `ORDER_REFUND_CONFLICT`; si gana la
// `PAIRS`, el paquete vuelve a «por preparar» y el cierre sigue valiendo con el par 1. Ningún par queda
// en dos devoluciones.
async function pairsVersusClose(): Promise<void> {
  const id = await twoPairs({ deliveryStatus: 'PREPARED' });
  const open = { no: 1, kind: 'PAIRS', lines: [{ lineNo: 2, units: 1, restock: true }] };
  const close = { reason: 'NOT_DELIVERED', restockLines: [1] };

  const [opened, closed] = await Promise.all([
    post(id, 'refunds', tokens.atencion, open),
    post(id, 'return', tokens.gerente, close),
  ]);

  expect(closed.status).toBe(200);
  expect([200, 409]).toContain(opened.status);
  const pairsWon = opened.status === 200;
  if (!pairsWon) expect(opened.body.error).toBe('ORDER_REFUND_CONFLICT');
  await expectPairsVersusClose(id, pairsWon);
}

// Lo que queda tras apartar y cerrar a la vez, según quién ganó.
async function expectPairsVersusClose(id: string, pairsWon: boolean): Promise<void> {
  const refunds = await refundsOf(id);
  const kinds = refunds.map((refund: { kind: string }) => [refund.kind, refund.amount_cents]);
  expect(kinds).toEqual(
    pairsWon
      ? [
          ['PAIRS', 28000],
          ['RETURN', 28000],
        ]
      : [['RETURN', 56000]]
  );
  expect(await unitsOutByLine(id)).toEqual(pairsWon ? [{ line_no: 2, units: 1 }] : []);
  const log = pairsWon
    ? ['REFUND_DUE', 'REFUND_DUE', 'RETURNED', 'STEP_BACK']
    : ['REFUND_DUE', 'RETURNED'];
  expect(await logOf(id)).toEqual(log);
  expect(await eventsOf(id, 'order.pairs_returned')).toBe(pairsWon ? 1 : 0);
  expect(await eventsOf(id, 'order.returned')).toBe(1);
}

// Apartar el par 2 y marcar «listo» a la vez: las dos dan 200. Si «listo» llega antes, apartar el
// par devuelve el paquete a «por preparar».
async function pairsVersusPrepared(): Promise<void> {
  const id = await twoPairs();
  const open = { no: 1, kind: 'PAIRS', lines: [{ lineNo: 2, units: 1, restock: false }] };

  const both = await Promise.all([
    post(id, 'refunds', tokens.atencion, open),
    post(id, 'prepared', tokens.despacho),
  ]);

  expect(both.map((res) => res.status)).toEqual([200, 200]);
  const [row] = await db().query('SELECT delivery_status FROM orders WHERE id = $1', [id]);
  const preparedFirst = row.delivery_status === 'PENDING';
  const log = preparedFirst ? ['PREPARED', 'REFUND_DUE', 'STEP_BACK'] : ['PREPARED', 'REFUND_DUE'];
  expect(await logOf(id)).toEqual(log);
  expect(await unitsOutByLine(id)).toEqual([{ line_no: 2, units: 1 }]);
}

// Ana repite su registro con su `key` mientras Luis lo corrige: si el reintento llega antes es 200
// sin cambios; si llega después, 409. Las dos veces termina `DUE` con una sola corrección.
async function settleVersusReopen(): Promise<void> {
  const key = randomUUID();
  const id = await withDone(key);
  const retry = { amountCents: 10000, method: 'QR', key };

  const [settled, reopened] = await Promise.all([
    post(id, 'refunds/1/done', tokens.atencion, retry),
    post(id, 'refunds/1/reopen', tokens.gerente, { at: DONE_AT.toISOString() }),
  ]);

  expect(reopened.status).toBe(200);
  expect([200, 409]).toContain(settled.status);
  if (settled.status === 409) expect(settled.body.error).toBe('ORDER_REFUND_CONFLICT');
  expect((await refundsOf(id))[0].status).toBe('DUE');
  expect(await logOf(id)).toEqual(['REFUND_BACK']);
}

// Corregir un registro y quitar la devolución a la vez: quitar una `DONE` es 409; quitar después de
// corregir la deja `VOID`. Nunca queda `DONE`.
async function reopenVersusVoid(): Promise<void> {
  const id = await withDone(randomUUID());
  const remove = { note: 'No había nada que devolver', key: randomUUID() };

  const [reopened, voided] = await Promise.all([
    post(id, 'refunds/1/reopen', tokens.gerente, { at: DONE_AT.toISOString() }),
    post(id, 'refunds/1/void', tokens.atencion, remove),
  ]);

  expect(reopened.status).toBe(200);
  expect([200, 409]).toContain(voided.status);
  const voidWon = voided.status === 200;
  if (!voidWon) expect(voided.body.error).toBe('ORDER_REFUND_CONFLICT');
  expect((await refundsOf(id))[0].status).toBe(voidWon ? 'VOID' : 'DUE');
  expect(await logOf(id)).toEqual(voidWon ? ['REFUND_BACK', 'REFUND_VOID'] : ['REFUND_BACK']);
}

const PAIRS: [string, () => Promise<void>][] = [
  ['OR «Both gave the money back»: registrar con registrar, dos personas', bothGaveMoneyBack],
  [
    'OR «Same account on two phones»: registrar con registrar, la misma cuenta',
    sameAccountTwoPhones,
  ],
  ['OR «Two people at once»: abrir con abrir', twoPeopleOpen],
  ['OR abrir PAIRS con cerrar', pairsVersusClose],
  ['OR abrir PAIRS con «listo»', pairsVersusPrepared],
  ['OR «Retry after a correction»: registrar con corregir', settleVersusReopen],
  ['OR corregir con quitar', reopenVersusVoid],
];

function pairCases(): void {
  it.each(PAIRS)('%s, 20 rondas', (_name, round) => repeat(round), ROUND_TIMEOUT);
}

describe('pares de acciones sobre una devolución a la vez sobre el mismo pedido', pairCases);

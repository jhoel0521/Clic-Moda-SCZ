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
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';
import { seedDeskOrder } from './orders-sql.js';

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp();
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const post = (id: string, tail: string, token?: string, body?: object) =>
  call(app, 'post', `/orders/${id}${tail}`, token, body);
const meId = async (token: string): Promise<string> =>
  (await call(app, 'get', '/auth/me', token)).body.id;

const pair = (sku: string): DeskLineSpec => ({
  ...{ sku, productName: `Producto ${sku}`, units: 1 },
  ...{ priceCents: 28000, status: 'SOLD' as const },
});

// Un pedido `PAID` de recojo por preparar, salvo lo que diga la prueba; devuelve su id.
async function seed(over: Partial<DeskOrderSpec> = {}): Promise<string> {
  const spec = deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', paidAt: at(0), ...over });
  return (await seedDeskOrder(db(), spec)).id;
}

// Todo lo que una llamada rechazada podría haber cambiado: el pedido, sus devoluciones, su historial
// y los eventos.
async function snapshot(id: string) {
  const query = (sql: string) => db().query(sql, [id]);
  return {
    order: await query('SELECT * FROM orders WHERE id = $1'),
    refunds: await query('SELECT * FROM order_refunds WHERE order_id = $1 ORDER BY refund_no'),
    lines: await query('SELECT * FROM order_refund_lines WHERE order_id = $1 ORDER BY refund_no'),
    log: await query('SELECT * FROM order_delivery_log WHERE order_id = $1 ORDER BY id'),
    events: await query('SELECT id FROM domain_events WHERE aggregate_id = $1 ORDER BY id'),
  };
}

// Las cuatro rutas de una devolución, cada una con un cuerpo válido sobre la devolución 1.
const REFUND_ROUTES: { tail: string; body: object }[] = [
  { tail: '/refunds', body: { no: 2, kind: 'EXTRA', amountCents: 5000, note: 'Pagó dos veces' } },
  { tail: '/refunds/1/done', body: { amountCents: 10000, method: 'QR', key: randomUUID() } },
  { tail: '/refunds/1/reopen', body: { at: at(1).toISOString() } },
  { tail: '/refunds/1/void', body: { note: 'No había nada que devolver', key: randomUUID() } },
];

const DUE_REFUND = { kind: 'EXTRA' as const, status: 'DUE' as const, amountCents: 10000 };

async function refundRoutesByRole(): Promise<void> {
  const id = await seed({ refunds: [{ ...DUE_REFUND, openedAt: at(1) }] });
  const before = await snapshot(id);

  for (const { tail, body } of REFUND_ROUTES) {
    const anonymous = await post(id, tail, undefined, body);
    const dispatch = await post(id, tail, tokens.despacho, body);
    expect([tail, anonymous.status, dispatch.status]).toEqual([tail, 401, 403]);
  }

  expect(await snapshot(id)).toEqual(before);
  await post(id, '/refunds/1/done', tokens.gerente, REFUND_ROUTES[1]?.body).expect(200);
}

function roleCases(): void {
  it(
    'OL «Roles per route»: las cuatro rutas de devolución dan 401 sin sesión y 403 con Despacho',
    refundRoutesByRole
  );
}

type Item = { kind: string; detail: string | null; by: string };

// Cierra un recojo listo, registra por QR, corrige y registra por efectivo: la devolución 1 es la
// `RETURN` del cierre.
async function closeAndRegister(id: string): Promise<void> {
  const close = { reason: 'NOT_DELIVERED', restockLines: [1] };
  const closed = await post(id, '/return', tokens.atencion, close).expect(200);
  expect(closed.body.refunds).toEqual([
    expect.objectContaining({ no: 1, kind: 'RETURN', status: 'DUE', amountCents: 28000 }),
  ]);
  const qr = { amountCents: 28000, method: 'QR', key: randomUUID() };
  const first = await post(id, '/refunds/1/done', tokens.atencion, qr).expect(200);
  const seen = { at: first.body.refunds[0].doneAt };
  await post(id, '/refunds/1/reopen', tokens.gerente, seen).expect(200);
  const cash = { amountCents: 28000, method: 'CASH', key: randomUUID() };
  const last = await post(id, '/refunds/1/done', tokens.gerente, cash).expect(200);
  expect(last.body.refunds[0]).toMatchObject({
    status: 'DONE',
    method: 'CASH',
    returnedCents: 28000,
  });
}

async function wholeCloseFlow(): Promise<void> {
  const id = await seed({ deliveryStatus: 'PREPARED', lines: [pair('SAN-37')] });

  await closeAndRegister(id);

  const res = await call(app, 'get', `/orders/${id}/history`, tokens.atencion).expect(200);
  const items: Item[] = res.body.items;
  expect(items.map((item) => [item.kind, item.detail])).toEqual([
    ...[
      ['REFUND_DONE', 'CASH 28000'],
      ['REFUND_BACK', 'QR 28000'],
    ],
    ...[
      ['REFUND_DONE', 'QR 28000'],
      ['REFUND_DUE', 'RETURN 28000'],
    ],
    ...[
      ['RETURNED', expect.anything()],
      ['PAID', null],
    ],
  ]);
  for (const item of items) expect(typeof item.by).toBe('string');
}

// OR «Retry after it was voided»: Atención aparta un par, no le llega la respuesta, el Gerente la
// quita y Atención repite la misma petición.
async function retryAfterVoid(): Promise<void> {
  const id = await seed({ lines: [pair('SAN-37'), pair('BOT-38')] });
  const open = { no: 1, kind: 'PAIRS', lines: [{ lineNo: 2, units: 1, restock: true }] };
  await post(id, '/refunds', tokens.atencion, open).expect(200);
  const remove = { note: 'Apareció el par', key: randomUUID() };
  await post(id, '/refunds/1/void', tokens.gerente, remove).expect(200);

  const again = await post(id, '/refunds', tokens.atencion, open).expect(200);

  expect(again.body.refunds).toEqual([
    expect.objectContaining({ no: 1, kind: 'PAIRS', status: 'VOID' }),
  ]);
  const count = 'SELECT count(*)::int AS n FROM order_refunds WHERE order_id = $1';
  expect((await db().query(count, [id]))[0].n).toBe(1);
}

// OR «Second payment on a cancelled order»: la `UNUSED` ya devuelta y un segundo pago.
async function secondPaymentOnCancelled(): Promise<void> {
  const unused = { kind: 'UNUSED' as const, status: 'DONE' as const, amountCents: 28000 };
  const id = await seed({
    ...{ status: 'CANCELLED', paidAt: undefined, paymentClaimedAt: at(1), lines: [pair('SAN-37')] },
    refunds: [{ ...unused, openedAt: at(2) }],
  });
  const body = { no: 2, kind: 'EXTRA', amountCents: 28000, note: 'Pagó otra vez' };

  const res = await post(id, '/refunds', tokens.atencion, body).expect(200);

  expect(res.body.refunds).toEqual([
    expect.objectContaining({ no: 1, kind: 'UNUSED', status: 'DONE' }),
    expect.objectContaining({ no: 2, kind: 'EXTRA', status: 'DUE', amountCents: 28000 }),
  ]);
}

// Un pedido apartado con el pago anotado, cancelado por la ruta: la `UNUSED` es de quien llamó.
async function unusedOwnedByCaller(): Promise<void> {
  const id = await placeTestOrder(app, {
    lines: [{ variantId: await stockedVariant(app, 5), units: 1 }],
  });
  await bringOrderTo(app, id, 'RESERVED');
  const claim =
    'UPDATE orders SET payment_claimed_at = now(), payment_claimed_by = $2 WHERE id = $1';
  await db().query(claim, [id, randomUUID()]);

  const res = await post(id, '/cancel', tokens.gerente).expect(200);

  expect(res.body.status).toBe('CANCELLED');
  const rows = await db().query(
    'SELECT kind, status, opened_by FROM order_refunds WHERE order_id = $1',
    [id]
  );
  expect(rows).toEqual([{ kind: 'UNUSED', status: 'DUE', opened_by: await meId(tokens.gerente) }]);
}

function flowCases(): void {
  it(
    'OR el cierre entero: abrir, registrar, corregir y registrar, con su historial',
    wholeCloseFlow
  );
  it(
    'OR «Retry after it was voided»: 200 con la devolución VOID y no se abre otra',
    retryAfterVoid
  );
  it(
    'OR «Second payment on a cancelled order»: otra EXTRA DUE y la UNUSED sigue DONE',
    secondPaymentOnCancelled
  );
  it(
    'OR la UNUSED de un apartado con el pago anotado, cancelado por la ruta, es de quien cancela',
    unusedOwnedByCaller
  );
}

describe('rutas de las devoluciones', () => {
  describe('roles', roleCases);
  describe('recorridos', flowCases);
});

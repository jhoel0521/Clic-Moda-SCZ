import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { orderBody, postOrder, unit } from '../support/orders-api.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { expireNow, stockedVariant, withSettlePump } from '../support/work.js';

const TIMEOUT = 30_000;
const ON = { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on' };

// Una app por configuración: cada `describe` arranca la suya con sus trabajadores y su espera.
function appFor(env: Record<string, string>) {
  const state = {} as { app: INestApplication<App>; tokens: StaffTokens };
  beforeAll(async () => {
    state.app = await startApp({ env });
    state.tokens = await seedTokens(state.app);
  }, TIMEOUT);
  afterAll(async () => {
    await state.app.close();
  }, TIMEOUT);
  beforeEach(async () => {
    await resetCatalog(state.app);
  }, TIMEOUT);
  return state;
}

const place = (s: ReturnType<typeof appFor>, body: object) =>
  postOrder(s.app, s.tokens.atencion, body);
const confirm = (s: ReturnType<typeof appFor>, id: string) =>
  call(s.app, 'post', `/orders/${id}/confirm-payment`, s.tokens.atencion);
const read = (s: ReturnType<typeof appFor>, id: string) =>
  call(s.app, 'get', `/orders/${id}`, s.tokens.atencion);

// Espera, sondeando el pedido, a que los trabajadores reales lo dejen en `status`.
async function untilStatus(s: ReturnType<typeof appFor>, id: string, status: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const { body } = await read(s, id);
    if (body.status === status) return body;
    await sleep(100);
  }
  throw new Error(`El pedido ${id} no llegó a ${status}`);
}

// Crea un pedido de 1 par, lo vence con el barrido y espera a que quede EXPIRED.
async function expiredOrder(s: ReturnType<typeof appFor>, variantId: string): Promise<string> {
  const created = await place(s, orderBody(variantId)).expect(201);
  await expireNow(s.app, await reservationsOf(s.app, created.body.id));
  await untilStatus(s, created.body.id, 'EXPIRED');
  return created.body.id;
}

type State = ReturnType<typeof appFor>;

async function reservedWithinWait(s: State): Promise<void> {
  const res = await place(s, orderBody(await stockedVariant(s.app, 3))).expect(201);

  expect(res.body.status).toBe('RESERVED');
  expect(res.body.lines[0]).toMatchObject({ status: 'ACTIVE', reservationStatus: 'ACTIVE' });
  expect(typeof res.body.lines[0].expiresAt).toBe('string');
}

async function rejectedInBody(s: State): Promise<void> {
  const res = await place(s, orderBody(await stockedVariant(s.app, 0))).expect(201);

  expect(res.body).toMatchObject({ status: 'REJECTED', rejectReason: 'INSUFFICIENT_STOCK' });
}

async function staffNotCapped(s: State): Promise<void> {
  const lines = [];
  for (let line = 0; line < 3; line++) lines.push(unit(await stockedVariant(s.app, 3)));

  const res = await place(s, orderBody('x', { lines })).expect(201);

  const statuses = res.body.lines.map(
    (line: { reservationStatus: string }) => line.reservationStatus
  );
  expect(res.body).toMatchObject({ status: 'RESERVED', source: 'STAFF' });
  expect(statuses).toEqual(['ACTIVE', 'ACTIVE', 'ACTIVE']);
}

async function lateAnswered(s: State): Promise<void> {
  const orderId = await expiredOrder(s, await stockedVariant(s.app, 3));

  const res = await confirm(s, orderId).expect(200);

  expect(res.body).toMatchObject({ status: 'RESERVED', attentionReason: 'PAYMENT_TO_CONFIRM' });
}

async function endingExpired(s: State): Promise<void> {
  const variantId = await stockedVariant(s.app, 1);
  const orderId = await expiredOrder(s, variantId);
  const other = await place(s, orderBody(variantId, { customer: { phone: '+59170000042' } }));
  await confirm(s, other.body.id).expect(200);

  const res = await confirm(s, orderId).expect(200);

  expect(res.body).toMatchObject({ status: 'EXPIRED', expireReason: 'LATE_PAYMENT_NO_STOCK' });
}

function liveCases(): void {
  const s = appFor({ ...ON, ORDER_SETTLE_WAIT_MS: '5000' });
  it('OL «Pair reserved within the wait»: 201 con RESERVED', () => reservedWithinWait(s), TIMEOUT);
  it('OL «Rejected order in the body»: 201 con REJECTED', () => rejectedInBody(s), TIMEOUT);
  it('OL «Staff order is not capped»: 201 con 3 reservas ACTIVE', () => staffNotCapped(s), TIMEOUT);
  it('OL «Late payment answered in the body»: 200 con RESERVED', () => lateAnswered(s), TIMEOUT);
  it('OL «Confirmation ending expired answers 200»', () => endingExpired(s), TIMEOUT);
}

describe('POST /orders con los trabajadores encendidos', liveCases);

async function confirmConfirming(s: State): Promise<void> {
  const variantId = await stockedVariant(s.app, 3);
  const orderId = await placeTestOrder(s.app, { lines: [unit(variantId)] });
  await bringOrderTo(s.app, orderId, 'RESERVED');
  const command = { orderId, confirmedBy: randomUUID(), maxWaitMs: 0 };
  expect((await s.app.get(ConfirmPaymentUseCase).execute(command)).status).toBe('CONFIRMING');

  // Como el trabajador real: sigue vaciando la cola hasta que responde (si una vuelta encuentra la
  // variante tomada por otra conexión, la siguiente la procesa).
  const res = await withSettlePump(s.app, () => confirm(s, orderId));

  expect([res.status, res.body.status]).toEqual([200, 'PAID']);
  const sales =
    "SELECT count(*)::int AS n FROM stock_movements WHERE variant_id = $1 AND type_code = 'SALE'";
  expect((await s.app.get(DataSource).query(sales, [variantId]))[0].n).toBe(1);
}

async function waitRunsOut(s: State): Promise<void> {
  const created = await place(s, orderBody(await stockedVariant(s.app, 3))).expect(202);

  const res = await read(s, created.body.id).expect(200);

  expect(created.body.status).toBe('RESERVING');
  expect(res.body).toMatchObject({ id: created.body.id, status: 'RESERVING' });
}

function confirmingCases(): void {
  const s = appFor({ ORDER_SETTLE_WAIT_MS: '5000' });
  it(
    'OL «Confirm a confirming order»: espera y devuelve PAID',
    () => confirmConfirming(s),
    TIMEOUT
  );
}

function runsOutCases(): void {
  const s = appFor({ ORDER_SETTLE_WAIT_MS: '0' });
  it('OL «Wait runs out»: 202 con RESERVING y GET lo devuelve', () => waitRunsOut(s), TIMEOUT);
}

describe('POST /orders con los trabajadores apagados', () => {
  describe('con la espera de 5 s', confirmingCases);
  describe('con la espera de 0 ms y la cola detenida', runsOutCases);
});

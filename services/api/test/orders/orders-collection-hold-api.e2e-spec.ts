import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { bringOrderTo, placeTestOrder, type ReachableStatus } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';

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
const confirm = (id: string, body?: object) =>
  call(app, 'post', `/orders/${id}/confirm-payment`, tokens.atencion, body);
const hold = (id: string, token = tokens.atencion) =>
  call(app, 'post', `/orders/${id}/collection-hold`, token);

async function orderIn(status: ReachableStatus, phone = '+59170000001'): Promise<string> {
  const lines = [{ variantId: await stockedVariant(app, 5), units: 1 }];
  const orderId = await placeTestOrder(app, { lines, phone });
  await bringOrderTo(app, orderId, status);
  return orderId;
}

const claimedBy = async (orderId: string): Promise<string | null> =>
  (await db().query('SELECT payment_claimed_by FROM orders WHERE id = $1', [orderId]))[0]
    .payment_claimed_by;

describe('POST /orders/:id/collection-hold', () => {
  it('CH «Receipt on a reserved order»: responde 200 como GET /orders/:id', async () => {
    const orderId = await orderIn('RESERVED');

    const res = await hold(orderId).expect(200);

    const read = await call(app, 'get', `/orders/${orderId}`, tokens.atencion).expect(200);
    expect(res.body).toEqual(read.body);
    expect(res.body.contact).toHaveProperty('deliveryAddress');
  });

  it('un pedido PAID da 409 ORDER_TRANSITION_CONFLICT', async () => {
    const orderId = await orderIn('PAID');

    const res = await hold(orderId).expect(409);

    expect(res.body).toMatchObject({ statusCode: 409, error: 'ORDER_TRANSITION_CONFLICT' });
  });

  it('un pedido que no existe da 404 ORDER_NOT_FOUND', async () => {
    const res = await hold('11111111-1111-4111-8111-111111111111').expect(404);

    expect(res.body.error).toBe('ORDER_NOT_FOUND');
  });
});

describe('POST /orders/:id/collection-hold: permisos', () => {
  it('CH «Dispatch cannot hold»: Despacho recibe 403', async () => {
    const orderId = await orderIn('RESERVED');

    await hold(orderId, tokens.despacho).expect(403);
  });
});

describe('POST /orders/:id/confirm-payment con expectedStatus', () => {
  it('OL «Expected status matches»: con RESERVED confirma como siempre', async () => {
    const orderId = await orderIn('RESERVED');

    const res = await confirm(orderId, { expectedStatus: 'RESERVED' });

    expect([200, 202]).toContain(res.status);
    expect(res.body.status).toBe('CONFIRMING');
  });

  it.each(['EXPIRED', 'CANCELLED', 'CONFIRMING', 'PAID'] as const)(
    'OL «Expected status no longer holds» (%s): 409 ORDER_STATUS_CHANGED y ningún pago anotado',
    async (status) => {
      const orderId = await orderIn(status);
      const before = await claimedBy(orderId);

      const res = await confirm(orderId, { expectedStatus: 'RESERVED' }).expect(409);

      expect(res.body).toMatchObject({ error: 'ORDER_STATUS_CHANGED', details: { status } });
      expect(await claimedBy(orderId)).toBe(before);
      const cases = await db().query('SELECT attention_reason FROM orders WHERE id = $1', [
        orderId,
      ]);
      expect(cases[0].attention_reason).toBeNull();
    }
  );
});

describe('POST /orders/:id/confirm-payment sin el estado esperado o con uno inválido', () => {
  it('OL «Without expected status»: un pedido EXPIRED sigue siendo un pago tardío', async () => {
    const orderId = await orderIn('EXPIRED');

    const res = await confirm(orderId);

    expect([200, 202]).toContain(res.status);
    expect(await claimedBy(orderId)).not.toBeNull();
  });

  it('un valor distinto de RESERVED da 422 en expectedStatus', async () => {
    const orderId = await orderIn('RESERVED');

    const res = await confirm(orderId, { expectedStatus: 'PAID' }).expect(422);

    expect(res.body.issues).toEqual([expect.objectContaining({ field: 'expectedStatus' })]);
  });

  it('CB «Another order of the same customer»: no confirma el otro pedido de la clienta', async () => {
    const closed = await orderIn('CANCELLED', '+59170000009');
    const other = await orderIn('RESERVED', '+59170000009');

    await confirm(closed, { expectedStatus: 'RESERVED' }).expect(409);

    expect(await claimedBy(other)).toBeNull();
    const row = await db().query('SELECT status FROM orders WHERE id = $1', [other]);
    expect(row[0].status).toBe('RESERVED');
  });
});

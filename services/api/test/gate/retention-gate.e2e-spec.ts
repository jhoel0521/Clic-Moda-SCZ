import { Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { RunRetentionUseCase } from '../../src/privacy/application/use-cases/run-retention.use-case.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { call, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { drainAll } from '../support/work.js';

const ADDRESS = 'Calle Los Pinos 123, zona Norte';
const CLIENTS = {
  never: { phone: '+59170000701', name: 'Ana Quispe' },
  paid: { phone: '+59170000702', name: 'Beatriz Rojas' },
};

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ env: { WEB_ORDER_LIMIT: '1000' } });
  tokens = await seedTokens(app);
  await app.get(DataSource).query('TRUNCATE retention_runs');
});

afterAll(async () => {
  await app.close();
});

const db = (): DataSource => app.get(DataSource);

async function stockedSku(): Promise<string> {
  const sku = `RET-${Date.now()}`;
  const variantId = (await insertVariant(db(), { sku, productName: `Producto ${sku}` })).value;
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 10)', [variantId]);
  return sku;
}

interface WebOrder {
  id: string;
  code: string;
}

// Un pedido web de 1 par, con la clienta dada; la cola lo deja `RESERVED`.
async function webOrder(sku: string, customer: { phone: string; name: string }): Promise<WebOrder> {
  const res = await request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', newKey())
    .send({ customer, deliveryMode: 'DELIVERY', lines: [{ sku, units: 1 }] });
  expect([201, 202]).toContain(res.status);
  await drainAll(app);
  return { id: res.body.id, code: res.body.code };
}

// Una llamada del personal que debe salir bien (2xx).
async function staff(method: 'put' | 'post', path: string, token: string, body?: object) {
  const res = await call(app, method, path, token, body);
  expect(res.status).toBeLessThan(300);
}

// Lleva el pedido y su clienta 91 días atrás: pasan el plazo de 90.
async function backdate(orderId: string): Promise<void> {
  await db().query("UPDATE orders SET status_since = now() - interval '91 days' WHERE id = $1", [
    orderId,
  ]);
  await db().query(
    `UPDATE customers SET seen_at = now() - interval '91 days'
     WHERE id = (SELECT customer_id FROM orders WHERE id = $1)`,
    [orderId]
  );
}

async function scenario(): Promise<{ never: WebOrder; paid: WebOrder }> {
  const sku = await stockedSku();
  const never = await webOrder(sku, CLIENTS.never);
  const delivery = { deliveryMode: 'DELIVERY', address: ADDRESS };
  await staff('put', `/orders/${never.id}/delivery`, tokens.gerente, delivery);
  await staff('post', `/orders/${never.id}/cancel`, tokens.gerente);
  await drainAll(app);
  const paid = await webOrder(sku, CLIENTS.paid);
  await staff('post', `/orders/${paid.id}/confirm-payment`, tokens.atencion);
  await drainAll(app);
  await backdate(never.id);
  await backdate(paid.id);
  return { never, paid };
}

const exists = async (sql: string, id: string): Promise<boolean> =>
  (await db().query(sql, [id])).length > 0;
const orderExists = (id: string) => exists('SELECT 1 FROM orders WHERE id = $1', id);
const linesExist = (id: string) => exists('SELECT 1 FROM order_lines WHERE order_id = $1', id);
const customerExists = (id: string) => exists('SELECT 1 FROM customers WHERE id = $1', id);
const customerOf = async (id: string): Promise<string> =>
  (await db().query('SELECT customer_id FROM orders WHERE id = $1', [id]))[0].customer_id;

afterEach(() => {
  vi.restoreAllMocks();
});

// Después de la pasada real: el pedido sin pagar y su clienta ya no están; el pagado y su clienta, sí.
async function onlyTheNeverPaidIsGone(never: WebOrder, paid: WebOrder, customers: string[]) {
  expect(await orderExists(never.id)).toBe(false);
  expect(await linesExist(never.id)).toBe(false);
  expect(await customerExists(customers[0] as string)).toBe(false);
  expect(await orderExists(paid.id)).toBe(true);
  expect(await customerExists(customers[1] as string)).toBe(true);
}

// El pedido ya no se ve, hay una fila por modo y el log no trae datos de nadie.
async function nothingLeaks(never: WebOrder, calls: unknown[][]): Promise<void> {
  await request(app.getHttpServer()).get(`/public/orders/${never.id}`).expect(404);
  const runs: { mode: string }[] = await db().query(
    'SELECT mode FROM retention_runs ORDER BY mode'
  );
  expect(runs.map((run) => run.mode)).toEqual(['APPLY', 'SIMULATE']);
  const sql = 'SELECT count(*)::int AS n FROM orders WHERE delivery_address = $1';
  expect((await db().query(sql, [ADDRESS]))[0].n).toBe(0);
  const written = JSON.stringify(calls);
  const { never: lost, paid } = CLIENTS;
  for (const secret of [lost.phone, lost.name, paid.phone, ADDRESS, never.id, never.code]) {
    expect(written).not.toContain(secret);
  }
}

describe('Puerta: los datos de contacto de un pedido nunca pagado se borran al cumplirse el plazo', () => {
  it('simula sin borrar, borra el pedido sin pagar con su clienta y deja el pagado', async () => {
    const { never, paid } = await scenario();
    const customers = [await customerOf(never.id), await customerOf(paid.id)];
    const spies = ['log', 'warn', 'error'].map((level) =>
      vi.spyOn(Logger.prototype, level as 'log').mockImplementation(() => undefined)
    );
    const useCase = app.get(RunRetentionUseCase);

    const simulated = await useCase.execute({ mode: 'SIMULATE', trigger: 'CLI' });
    expect([simulated.ordersDeleted, await orderExists(never.id)]).toEqual([1, true]);
    await useCase.execute({ mode: 'APPLY', trigger: 'CLI' });

    await onlyTheNeverPaidIsGone(never, paid, customers);
    await nothingLeaks(
      never,
      spies.flatMap((spy) => spy.mock.calls)
    );
  });
});

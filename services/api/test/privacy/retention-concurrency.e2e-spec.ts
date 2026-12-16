import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { ReceiveInboundUseCase } from '../../src/conversations/application/use-cases/receive-inbound.use-case.js';
import { RunRetentionUseCase } from '../../src/privacy/application/use-cases/run-retention.use-case.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { newKey } from '../support/orders-api.js';
import { drainAll } from '../support/work.js';

const ROUNDS = 20;
let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ env: { WEB_ORDER_LIMIT: '1000' } });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

const db = (): DataSource => app.get(DataSource);
const apply = () => app.get(RunRetentionUseCase).execute({ mode: 'APPLY', trigger: 'CLI' });
const phoneOf = (round: number): string => `+5917${String(1_000_000 + round)}`;

// Una ronda parte de cero sin borrar a las usuarias del personal (login con límite de intentos).
async function freshRound(): Promise<string> {
  await resetCatalog(app);
  await db().query('TRUNCATE retention_runs, simulator_deliveries, conversations CASCADE');
  const sku = `CON-${randomUUID()}`;
  const variantId = (await insertVariant(db(), { sku, productName: `Producto ${sku}` })).value;
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 50)', [variantId]);
  return sku;
}

const webBody = (sku: string, phone: string) => ({
  customer: { phone, name: 'Clienta Prueba' },
  deliveryMode: 'DELIVERY',
  lines: [{ sku, units: 1 }],
});

const postWeb = (sku: string, phone: string) =>
  request(app.getHttpServer())
    .post('/public/orders')
    .set('Idempotency-Key', newKey())
    .send(webBody(sku, phone));

// Una clienta con un pedido cancelado y vencido, lista para borrarse en la pasada.
async function expiredCustomer(sku: string, phone: string): Promise<string> {
  const created = await postWeb(sku, phone);
  await drainAll(app);
  await call(app, 'post', `/orders/${created.body.id}/cancel`, tokens.gerente);
  await drainAll(app);
  await db().query("UPDATE orders SET status_since = now() - interval '91 days' WHERE id = $1", [
    created.body.id,
  ]);
  await db().query("UPDATE customers SET seen_at = now() - interval '91 days' WHERE phone = $1", [
    phone,
  ]);
  return created.body.id;
}

async function newOrderDuringPass(round: number): Promise<void> {
  const sku = await freshRound();
  const phone = phoneOf(round);
  await expiredCustomer(sku, phone);

  const [, fresh] = await Promise.all([apply(), postWeb(sku, phone)]);

  expect([201, 202]).toContain(fresh.status);
  const rows = await db().query(
    `SELECT c.phone FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = $1`,
    [fresh.body.id]
  );
  expect(rows[0]?.phone).toBe(phone);
}

async function latePaymentDuringPass(round: number): Promise<void> {
  const sku = await freshRound();
  const id = await expiredCustomer(sku, phoneOf(round));

  const [, confirm] = await Promise.all([
    apply(),
    call(app, 'post', `/orders/${id}/confirm-payment`, tokens.atencion),
  ]);

  const rows = await db().query('SELECT payment_claimed_at FROM orders WHERE id = $1', [id]);
  if (rows.length === 1) expect(rows[0].payment_claimed_at).not.toBeNull();
  else expect(confirm.status).toBe(404);
}

async function customerWritesDuringPass(round: number): Promise<void> {
  await freshRound();
  const phone = phoneOf(round);
  const old = new Date(Date.now() - 91 * 86_400_000);
  const id = randomUUID();
  await db().query(
    `INSERT INTO conversations (id, channel, contact_phone, state, state_since, created_at, updated_at)
     VALUES ($1, 'SIMULATOR', $2, 'AGENT', $3, $3, $3)`,
    [id, phone, old]
  );

  const inbound = { channel: 'SIMULATOR', externalId: randomUUID(), phone, body: 'Hola' } as const;
  await Promise.all([apply(), app.get(ReceiveInboundUseCase).execute(inbound)]);

  const rows = await db().query(
    `SELECT m.body FROM conversation_messages m JOIN conversations c ON c.id = m.conversation_id
     WHERE c.contact_phone = $1 AND m.body = 'Hola'`,
    [phone]
  );
  expect(rows).toHaveLength(1);
}

async function inRounds(round: (n: number) => Promise<void>): Promise<void> {
  for (let n = 0; n < ROUNDS; n++) await round(n);
}

describe('Borrado por plazo contra operaciones en curso (20 rondas cada una)', () => {
  // DR «New order from a customer being purged»
  it(
    'un pedido nuevo de la clienta que se borra queda con una clienta existente',
    () => inRounds(newOrderDuringPass),
    120_000
  );

  // DR «Late payment during a pass»
  it(
    'un pago tardío durante la pasada deja el pedido con el pago anotado o lo encuentra ya borrado',
    () => inRounds(latePaymentDuringPass),
    120_000
  );

  // whatsapp-channel 6.4 «Customer writes during the run»
  it(
    'un mensaje de la clienta durante la pasada queda guardado en un chat',
    () => inRounds(customerWritesDuringPass),
    120_000
  );
});

import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

const ON_HAND = 3;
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
const confirm = (id: string, token: string) =>
  call(app, 'post', `/orders/${id}/confirm-payment`, token);
const count = async (sql: string, params: unknown[] = []): Promise<number> =>
  (await db().query(`SELECT count(*)::int AS n ${sql}`, params))[0].n;
const eventCount = (orderId: string, type: string): Promise<number> =>
  count('FROM domain_events WHERE aggregate_id = $1 AND type = $2', [orderId, type]);

// Un pedido RESERVED de 1 par; devuelve su id y el de su variante.
async function reservedOrder(): Promise<{ orderId: string; variantId: string }> {
  const variantId = await stockedVariant(app, ON_HAND);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, orderId, 'RESERVED');
  return { orderId, variantId };
}

// Lo que confirmar dos veces debe dejar: un solo pago, una sola venta y una sola baja de existencia.
async function expectPaidOnce(orderId: string, variantId: string): Promise<void> {
  const [row] = await db().query(
    'SELECT status, paid_at, payment_claimed_at FROM orders WHERE id = $1',
    [orderId]
  );
  expect(row.status).toBe('PAID');
  expect(row.paid_at).toBeInstanceOf(Date);
  expect(row.payment_claimed_at).toBeInstanceOf(Date);
  expect(await eventCount(orderId, 'order.paid')).toBe(1);
  expect(await eventCount(orderId, 'order.payment_confirmed')).toBe(1);
  const sales = "FROM stock_movements WHERE variant_id = $1 AND type_code = 'SALE'";
  expect(await count(sales, [variantId])).toBe(1);
  expect(await count("FROM stock_commands WHERE type = 'SELL'")).toBe(1);
  const level = 'SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1';
  expect((await db().query(level, [variantId]))[0]).toEqual({ on_hand: ON_HAND - 1, reserved: 0 });
}

async function confirmInSequence(): Promise<void> {
  const { orderId, variantId } = await reservedOrder();

  await confirm(orderId, tokens.atencion);
  await drainAll(app);
  const claimed = (await db().query('SELECT * FROM orders WHERE id = $1', [orderId]))[0];
  const again = await confirm(orderId, tokens.atencion);
  await drainAll(app);

  expect([again.status, again.body.status]).toEqual([200, 'PAID']);
  const [after] = await db().query('SELECT * FROM orders WHERE id = $1', [orderId]);
  const stamps = [after.paid_at, after.payment_claimed_at];
  expect(stamps).toEqual([claimed.paid_at, claimed.payment_claimed_at]);
  await expectPaidOnce(orderId, variantId);
}

async function confirmAtTheSameTime(): Promise<void> {
  const { orderId, variantId } = await reservedOrder();

  const responses = await Promise.all([
    confirm(orderId, tokens.atencion),
    confirm(orderId, tokens.gerente),
  ]);
  await drainAll(app);

  for (const response of responses) expect([200, 202]).toContain(response.status);
  await expectPaidOnce(orderId, variantId);
}

function confirmTwiceCases(): void {
  it(
    'OL «Confirm twice»: confirmar, vaciar, confirmar y vaciar deja un solo pago',
    confirmInSequence
  );
  it('OL «Confirm twice at the same time»: Atención y Gerente a la vez', confirmAtTheSameTime);
}

describe('Puerta: confirmar dos veces', confirmTwiceCases);

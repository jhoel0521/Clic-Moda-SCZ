import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { orderBody, postOrder } from '../support/orders-api.js';
import { stockedVariant } from '../support/work.js';

const LIMIT_MS = 60_000;
const ENV = {
  ...{ STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', RESERVATION_SWEEPER: 'on' },
  ...{ RESERVATION_SWEEP_MS: '30000', RESERVATION_TTL_SECONDS: '6' },
  ...{ ORDER_RESERVING_TIMEOUT_SECONDS: '5', ORDER_SETTLE_WAIT_MS: '5000' },
};
let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ env: ENV });
  tokens = await seedTokens(app);
  await resetCatalog(app);
}, 30_000);

afterAll(async () => {
  await app.close();
});

const availableOf = async (variantId: string): Promise<number> => {
  const sql = 'SELECT on_hand - reserved AS available FROM stock_levels WHERE variant_id = $1';
  return (await app.get(DataSource).query(sql, [variantId]))[0].available;
};

// Sondea cada 250 ms hasta que el disponible vuelve a 1; devuelve ese momento.
async function waitForPair(variantId: string): Promise<number> {
  while ((await availableOf(variantId)) !== 1) await sleep(250);
  return Date.now();
}

describe('Puerta: una reserva vencida devuelve el par en 60 s o menos', () => {
  it('SR «Expired reservation returns the pair»: con el barrido en 30 s y el TTL en 6 s', async () => {
    const variantId = await stockedVariant(app, 1);
    const created = await postOrder(app, tokens.atencion, orderBody(variantId)).expect(201);
    expect(created.body.status).toBe('RESERVED');
    const expiresAt = new Date(created.body.lines[0].expiresAt).getTime();
    expect(await availableOf(variantId)).toBe(0);

    const returnedAt = await waitForPair(variantId);

    console.info(`14.2 el par volvió ${returnedAt - expiresAt} ms después de expiresAt`);
    expect(returnedAt - expiresAt).toBeLessThanOrEqual(LIMIT_MS);
  }, 90_000);
});

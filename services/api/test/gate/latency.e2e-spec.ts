import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { orderBody, postOrder } from '../support/orders-api.js';
import { stockedVariant } from '../support/work.js';

const ORDERS = 20;
const LIMIT_MS = 2000;
const ENV = { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', ORDER_SETTLE_WAIT_MS: '5000' };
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

// Crea los pedidos uno tras otro, con un teléfono cada uno; devuelve las duraciones y los estados.
async function placeInSequence(variantId: string) {
  const durations: number[] = [];
  const statuses: number[] = [];
  for (let n = 0; n < ORDERS; n++) {
    const customer = { phone: `+5917080${String(n).padStart(4, '0')}` };
    const started = performance.now();
    const res = await postOrder(app, tokens.atencion, orderBody(variantId, { customer }));
    durations.push(performance.now() - started);
    statuses.push(res.status);
  }
  return { durations, statuses };
}

// Rango más cercano: con las duraciones ordenadas, la posición ceil(0,95 × 20) = 19.
const p95Of = (durations: number[]): number =>
  [...durations].sort((a, b) => a - b)[Math.ceil(0.95 * ORDERS) - 1]!;

describe('Latencia de POST /orders', () => {
  it('OL «Latency threshold»: 20 pedidos seguidos con un p95 de 2000 ms o menos', async () => {
    const { durations, statuses } = await placeInSequence(await stockedVariant(app, ORDERS));

    const p95 = p95Of(durations);
    console.info(`14.8 p95: ${p95.toFixed(0)} ms; todas: ${durations.map(Math.round).join(', ')}`);
    expect(statuses).toEqual(Array.from({ length: ORDERS }, () => 201));
    expect(p95).toBeLessThanOrEqual(LIMIT_MS);
  }, 60_000);
});

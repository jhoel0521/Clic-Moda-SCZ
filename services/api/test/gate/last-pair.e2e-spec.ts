import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { resetCatalog, startApp } from '../support/http.js';
import { placeTestOrder } from '../support/orders.js';
import { drainAll, stockedVariant } from '../support/work.js';

const PAIRS = 50;
const LOOPS = 5;
let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

const db = (): DataSource => app.get(DataSource);

// Corre `loops` bucles a la vez de `execute()` hasta `null`; llama a `onStep` tras cada paso.
async function processConcurrently(loops: number, onStep: () => Promise<void>): Promise<void> {
  const useCase = app.get(ProcessNextStockCommandUseCase);
  const loop = async (): Promise<void> => {
    while ((await useCase.execute()) !== null) await onStep();
  };
  await Promise.all(Array.from({ length: loops }, loop));
}

// Crea los 50 pedidos STAFF de 1 par a la vez, cada uno con su teléfono.
async function placeAll(variantId: string): Promise<void> {
  const lines = [{ variantId, units: 1 }];
  const phone = (n: number): string => `+5917100${String(n).padStart(4, '0')}`;
  const orders = Array.from({ length: PAIRS }, (_, n) =>
    placeTestOrder(app, { lines, source: 'STAFF', phone: phone(n) })
  );
  await Promise.all(orders);
}

async function deliverPlaced(): Promise<void> {
  while (await app.get(EventDispatcher).dispatchOnce()) continue;
}

async function available(variantId: string): Promise<number> {
  const sql = 'SELECT on_hand - reserved AS available FROM stock_levels WHERE variant_id = $1';
  return (await db().query(sql, [variantId]))[0].available;
}

async function runGate(variantId: string): Promise<number> {
  let minimum = await available(variantId);
  await placeAll(variantId);
  await deliverPlaced();
  await processConcurrently(LOOPS, async () => {
    minimum = Math.min(minimum, await available(variantId));
  });
  await drainAll(app);
  return minimum;
}

async function outcomes(): Promise<{ status: string; reject_reason: string | null; n: number }[]> {
  const sql = `SELECT status, reject_reason, count(*)::int AS n FROM orders
               GROUP BY status, reject_reason ORDER BY n`;
  return db().query(sql);
}

describe('Puerta: 50 reservas simultáneas del último par', () => {
  it('SR «Last pair under contention»: 1 RESERVED, 49 REJECTED y el disponible nunca baja de 0', async () => {
    await resetCatalog(app);
    const variantId = await stockedVariant(app, 1);

    const minimum = await runGate(variantId);

    const result = await outcomes();
    console.info(`14.1 minimo de disponible: ${minimum}; pedidos: ${JSON.stringify(result)}`);
    expect(result).toEqual([
      { status: 'RESERVED', reject_reason: null, n: 1 },
      { status: 'REJECTED', reject_reason: 'INSUFFICIENT_STOCK', n: 49 },
    ]);
    const level = 'SELECT on_hand, reserved FROM stock_levels WHERE variant_id = $1';
    expect((await db().query(level, [variantId]))[0]).toEqual({ on_hand: 1, reserved: 1 });
    expect(minimum).toBeGreaterThanOrEqual(0);
    expect(await minimumAfterInEvents()).toBeGreaterThanOrEqual(0);
  }, 60_000);
});

async function minimumAfterInEvents(): Promise<number> {
  const sql = `SELECT count(*)::int AS n, min((payload->>'availableAfter')::int) AS lowest
               FROM domain_events WHERE type LIKE 'reservation.%'`;
  const [row] = await db().query(sql);
  expect(row.n).toBeGreaterThanOrEqual(PAIRS);
  return row.lowest;
}

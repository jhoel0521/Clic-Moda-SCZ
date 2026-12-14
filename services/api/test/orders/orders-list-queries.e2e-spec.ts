import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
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

// Cuenta las consultas SQL que llegan a Postgres mientras se ejecuta `action`.
async function countQueries(action: () => Promise<unknown>): Promise<number> {
  const runner = app.get(DataSource).createQueryRunner();
  const proto = Object.getPrototypeOf(runner) as {
    query: (...args: unknown[]) => Promise<unknown>;
  };
  const original = proto.query;
  let count = 0;
  proto.query = function (this: unknown, ...args: unknown[]) {
    count += 1;
    return original.apply(this, args);
  };
  try {
    await action();
  } finally {
    proto.query = original;
    await runner.release();
  }
  return count;
}

// Los pedidos `from` a `to`, cada uno con 2 líneas de SKU propios y una clienta propia.
async function seedOrders(from: number, to: number): Promise<void> {
  for (let n = from; n <= to; n++) {
    const line = (suffix: string) => ({
      ...{ sku: `SKU-${n}-${suffix}`, productName: `Producto ${n}-${suffix}`, units: 1 },
      ...{ priceCents: 10000, status: 'ACTIVE' as const },
    });
    await seedDeskOrder(app.get(DataSource), {
      ...{ status: 'RESERVED', source: 'STAFF', createdAt: new Date(Date.now() - n * 60_000) },
      ...{ customer: { phone: `+5917${String(n).padStart(7, '0')}`, name: `Clienta ${n}` } },
      ...{ recipientName: null, lines: [line('a'), line('b')] },
    });
  }
}

const listOnce = () => call(app, 'get', '/orders?group=all', tokens.atencion).expect(200);

describe('GET /orders: consultas fijas', () => {
  it('OD «Twenty orders cost the same as two»: las mismas consultas, con webHold', async () => {
    await seedOrders(1, 2);
    const few = await countQueries(listOnce);
    await seedOrders(3, 20);

    const many = await countQueries(listOnce);

    expect((await listOnce()).body.items).toHaveLength(20);
    expect(few).toBeGreaterThanOrEqual(3);
    expect(many).toBe(few);
  }, 60_000);
});

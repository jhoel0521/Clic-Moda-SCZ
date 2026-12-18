import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import {
  at,
  deskOrder,
  type DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { seedDeskOrder } from './orders-sql.js';

// Son las 00:30 del 18/12 en La Paz (UTC-4): el «hoy» del tablero empieza a las 04:00 UTC.
const NOW = new Date('2026-12-18T04:30:00.000Z');
const ADDRESS = 'Calle Sucre 123';

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: new FakeClock(NOW) }] });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const board = (token: string = tokens.despacho) => call(app, 'get', '/orders/dispatch', token);
const idsOf = (body: { items: { id: string }[] }): string[] => body.items.map((item) => item.id);

// Un pedido `PAID` de recojo por preparar, salvo lo que diga la prueba; devuelve su id.
async function seed(over: Partial<DeskOrderSpec> = {}): Promise<string> {
  const spec = deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', paidAt: at(0), ...over });
  return (await seedDeskOrder(db(), spec)).id;
}

const terminal = (over: Partial<DeskOrderSpec> = {}): Promise<string> =>
  seed({ deliveryMode: 'TERMINAL', ...over });

// Un pedido que no está pagado: el tablero no debe traerlo.
const unpaid = (over: Partial<DeskOrderSpec>) =>
  seedDeskOrder(db(), deskOrder({ deliveryMode: 'PICKUP', ...over }));

// El estante de la variante de un SKU.
const shelve = (sku: string, location: string) =>
  db().query(
    `INSERT INTO stock_levels (variant_id, location)
     SELECT id, $2 FROM product_variants WHERE sku = $1`,
    [sku, location]
  );

async function onlyOpenPaid(): Promise<void> {
  const open = [
    await seed({ deliveryStatus: 'PENDING', paidAt: at(1) }),
    await seed({ deliveryStatus: 'PREPARED', paidAt: at(2) }),
    await terminal({ deliveryStatus: 'SENT', paidAt: at(3) }),
  ];
  await seed({ deliveryStatus: 'DELIVERED', paidAt: at(4) });
  await terminal({ deliveryStatus: 'RETURNED', paidAt: at(5) });
  await unpaid({ status: 'RESERVED' });
  await unpaid({ status: 'CONFIRMING', attentionReason: 'SALE_NOT_APPLIED' });

  for (const token of Object.values(tokens)) {
    const res = await board(token).expect(200);
    expect(idsOf(res.body).sort()).toEqual([...open].sort());
    expect(res.body).toMatchObject({ serverNow: NOW.toISOString(), truncated: false });
  }
}

async function deliveredToday(): Promise<void> {
  // 17/12 a las 23:50 y 18/12 a las 00:10, en La Paz.
  const beforeMidnight = new Date('2026-12-18T03:50:00.000Z');
  const afterMidnight = new Date('2026-12-18T04:10:00.000Z');
  await seed({ deliveryStatus: 'DELIVERED', deliveredAt: beforeMidnight });
  await seed({ deliveryStatus: 'DELIVERED', deliveredAt: afterMidnight });

  const res = await board().expect(200);

  expect(res.body).toMatchObject({ deliveredToday: 1, items: [] });
}

// Cuenta las consultas SQL que llegan a Postgres mientras se ejecuta `action`.
async function countQueries(action: () => Promise<unknown>): Promise<number> {
  const runner = db().createQueryRunner();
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
      ...{ priceCents: 10000, status: 'SOLD' as const },
    });
    const customer = { phone: `+5917${String(n).padStart(7, '0')}`, name: `Clienta ${n}` };
    await seed({ paidAt: at(n), customer, lines: [line('a'), line('b')] });
  }
}

async function sameQueries(): Promise<void> {
  await seedOrders(1, 2);
  const few = await countQueries(() => board().expect(200));
  await seedOrders(3, 20);

  const many = await countQueries(() => board().expect(200));

  expect((await board().expect(200)).body.items).toHaveLength(20);
  expect(few).toBeGreaterThanOrEqual(3);
  expect(many).toBe(few);
}

async function tooMany(): Promise<void> {
  const ids: string[] = [];
  for (let n = 0; n <= 300; n++) ids.push(await seed({ paidAt: at(n) }));

  const res = await board().expect(200);

  expect(res.body.truncated).toBe(true);
  expect(res.body.items).toHaveLength(300);
  expect(new Set(idsOf(res.body))).toEqual(new Set(ids.slice(1)));
}

async function withoutSession(): Promise<void> {
  const res = await call(app, 'get', '/orders/dispatch').expect(401);

  expect(res.body).toMatchObject({ statusCode: 401 });
}

function boardCases(): void {
  it(
    'DB «Only open paid orders»: solo PENDING, PREPARED y SENT, para los tres roles',
    onlyOpenPaid
  );
  it('DB «Delivered today»: pasada la medianoche de La Paz cuenta 1', deliveredToday);
  it('DB «Same number of queries»: 2 pedidos y 20 de 2 líneas', sameQueries, 120_000);
  it('DB «Too many orders»: 301 abiertos dan 300 y truncated true', tooMany, 120_000);
  it('DB «Without session»: 401', withoutSession);
}

async function itemWithShelf(): Promise<void> {
  const id = await seed({ paidAt: at(1) });
  await shelve('SAN-37', 'B-3');

  const res = await board().expect(200);

  const [item] = res.body.items;
  expect(item).toMatchObject({ id, deliveryMode: 'PICKUP', deliveryStatus: 'PENDING' });
  expect(item).toMatchObject({ missing: null, alert: null, problem: null, note: null });
  expect(item.code).toMatch(/^A-\d{4}$/);
  expect(item.contact).toEqual({
    ...{ name: 'Ana', phone: '+59171234567', recipientName: null, city: null },
  });
  expect(item.lines[0]).toMatchObject({ sku: 'SAN-37', units: 1, location: 'B-3' });
}

async function homeWithoutAddress(): Promise<void> {
  const home = await seed({ deliveryMode: 'DELIVERY', paidAt: at(1) });
  const located = { deliveryMode: 'DELIVERY' as const, deliveryAddress: ADDRESS, paidAt: at(2) };
  const withAddress = await seed(located);

  const res = await board().expect(200);

  const missing = Object.fromEntries(
    res.body.items.map((item: { id: string; missing: string | null }) => [item.id, item.missing])
  );
  expect(missing).toEqual({ [home]: 'ADDRESS', [withAddress]: null });
  expect(JSON.stringify(res.body)).not.toContain(ADDRESS);
}

function itemCases(): void {
  it('DB «Item with its shelf»: la línea trae location «B-3»', itemWithShelf);
  it('DB «Home delivery without address»: missing ADDRESS y sin la dirección', homeWithoutAddress);
}

describe('GET /orders/dispatch', () => {
  describe('qué pedidos trae', boardCases);
  describe('cada ítem', itemCases);
});

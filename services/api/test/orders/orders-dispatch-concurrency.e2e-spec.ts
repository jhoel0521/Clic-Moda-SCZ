import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  at,
  deskOrder,
  type DeskOrderSpec,
} from '../../src/orders/testing/order-desk.reader.contract.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { seedDeskOrder } from './orders-sql.js';

const ROUNDS = 20;
const ROUND_TIMEOUT = 120_000;
const ADDRESS = 'Calle Sucre 123';
const SENT_AT = at(5);
const PAIR = {
  ...{ sku: 'SAN-37', productName: 'Sandalia Mia', units: 1 },
  ...{ priceCents: 28000, status: 'SOLD' as const },
};

let app: INestApplication<App>;
let tokens: StaffTokens;
let atencionId: string;

beforeAll(async () => {
  app = await startApp();
  tokens = await seedTokens(app);
  atencionId = (await call(app, 'get', '/auth/me', tokens.atencion)).body.id;
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const post = (id: string, tail: string, token: string, body?: object) =>
  call(app, 'post', `/orders/${id}/${tail}`, token, body);
const rowOf = async (id: string) =>
  (await db().query('SELECT * FROM orders WHERE id = $1', [id]))[0];

// Los `kind` del historial del pedido, en el orden en que se anotaron.
async function logOf(id: string): Promise<string[]> {
  const sql = 'SELECT kind FROM order_delivery_log WHERE order_id = $1 ORDER BY id';
  const rows = await db().query(sql, [id]);
  return rows.map((row: { kind: string }) => row.kind);
}

async function returnedEvents(id: string): Promise<number> {
  const sql = `SELECT count(*)::int AS n FROM domain_events
               WHERE aggregate_id = $1 AND type = 'order.returned'`;
  return (await db().query(sql, [id]))[0].n;
}

// Un pedido `PAID` de una línea, por preparar, a domicilio con dirección salvo lo que diga la prueba.
async function seed(over: Partial<DeskOrderSpec>): Promise<string> {
  const base = { status: 'PAID' as const, paidAt: at(0), lines: [PAIR] };
  const spec = deskOrder({ ...base, deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS, ...over });
  return (await seedDeskOrder(db(), spec)).id;
}

const pickup = (over: Partial<DeskOrderSpec>): Promise<string> =>
  seed({ deliveryMode: 'PICKUP', deliveryAddress: undefined, ...over });

// Repite una ronda: cada una siembra su propio pedido y lanza las dos peticiones a la vez.
async function repeat(round: () => Promise<void>): Promise<void> {
  for (let n = 0; n < ROUNDS; n++) await round();
}

async function sentTwice(): Promise<void> {
  const id = await seed({ deliveryStatus: 'PREPARED' });

  const both = await Promise.all([
    post(id, 'sent', tokens.atencion),
    post(id, 'sent', tokens.despacho),
  ]);

  expect(both.map((res) => res.status)).toEqual([200, 200]);
  const row = await rowOf(id);
  expect(row.delivery_status).toBe('SENT');
  expect(both.map((res) => res.body.sentBy)).toEqual([row.sent_by, row.sent_by]);
  expect(await logOf(id)).toEqual(['SENT']);
}

async function deliveredTwice(): Promise<void> {
  const id = await seed({ deliveryStatus: 'SENT', sentAt: SENT_AT });

  const both = await Promise.all([
    post(id, 'delivered', tokens.atencion),
    post(id, 'delivered', tokens.despacho),
  ]);

  expect(both.map((res) => res.status)).toEqual([200, 200]);
  const row = await rowOf(id);
  expect(row.delivery_status).toBe('DELIVERED');
  expect(both.map((res) => res.body.deliveredBy)).toEqual([row.delivered_by, row.delivered_by]);
  expect(await logOf(id)).toEqual(['DELIVERED']);
}

// En un pedido «en camino», una de las dos gana y la otra recibe 409: ninguna puede dar 200 después.
async function deliveredVersusStepBack(): Promise<void> {
  const id = await seed({ deliveryStatus: 'SENT', sentAt: SENT_AT });
  const back = { from: 'SENT', at: SENT_AT.toISOString() };

  const [delivered, undone] = await Promise.all([
    post(id, 'delivered', tokens.despacho),
    post(id, 'step-back', tokens.atencion, back),
  ]);

  expect([delivered.status, undone.status].sort()).toEqual([200, 409]);
  const deliveredWon = delivered.status === 200;
  const loser = deliveredWon ? undone : delivered;
  expect(loser.body.error).toBe('ORDER_TRANSITION_CONFLICT');
  const row = await rowOf(id);
  expect(row.delivery_status).toBe(deliveredWon ? 'DELIVERED' : 'PREPARED');
  expect([row.delivered_at === null, row.sent_at === null]).toEqual(
    deliveredWon ? [false, false] : [true, true]
  );
  expect(await logOf(id)).toEqual([deliveredWon ? 'DELIVERED' : 'STEP_BACK']);
}

// Gana una sola: el cierre con su único `order.returned`, o la entrega sin ningún evento.
async function closeVersusDelivered(): Promise<void> {
  const id = await pickup({ deliveryStatus: 'PREPARED' });
  const body = { reason: 'NOT_DELIVERED', restockLines: [1] };

  const [closed, delivered] = await Promise.all([
    post(id, 'return', tokens.atencion, body),
    post(id, 'delivered', tokens.despacho),
  ]);

  expect([closed.status, delivered.status].sort()).toEqual([200, 409]);
  const closedWon = closed.status === 200;
  const row = await rowOf(id);
  expect(row.delivery_status).toBe(closedWon ? 'RETURNED' : 'DELIVERED');
  expect([row.returned_at === null, row.delivered_at === null]).toEqual(
    closedWon ? [false, true] : [true, false]
  );
  // El cierre abre además su devolución (order-refunds).
  expect(await logOf(id)).toEqual(closedWon ? ['RETURNED', 'REFUND_DUE'] : ['DELIVERED']);
  expect(await returnedEvents(id)).toBe(closedWon ? 1 : 0);
}

// Mismo motivo y mismas líneas: las dos dan 200, queda la nota de quien cerró primero y un solo evento.
async function closeTwice(): Promise<void> {
  const id = await pickup({ deliveryStatus: 'PREPARED' });
  const body = { reason: 'OTHER', restockLines: [1] };

  const both = await Promise.all([
    post(id, 'return', tokens.atencion, { ...body, note: 'nota de Atención' }),
    post(id, 'return', tokens.gerente, { ...body, note: 'nota del Gerente' }),
  ]);

  expect(both.map((res) => res.status)).toEqual([200, 200]);
  const row = await rowOf(id);
  const note = row.returned_by === atencionId ? 'nota de Atención' : 'nota del Gerente';
  expect(row).toMatchObject({ delivery_status: 'RETURNED', return_note: note });
  expect(both.map((res) => res.body.returnedBy)).toEqual([row.returned_by, row.returned_by]);
  expect(await logOf(id)).toEqual(['RETURNED', 'REFUND_DUE']);
  expect(await returnedEvents(id)).toBe(1);
}

const PAIRS: [string, () => Promise<void>][] = [
  ['DL «Two people at the same time»: «salió» con «salió»', sentTwice],
  ['DL «Delivered twice at the same time»: «entregado» con «entregado»', deliveredTwice],
  ['DL «Someone moved it meanwhile»: «entregado» con «volver un paso»', deliveredVersusStepBack],
  ['DL «Closing and delivering at the same time»: «cerrar» con «entregado»', closeVersusDelivered],
  ['DL «Closed twice the same way»: «cerrar» con «cerrar»', closeTwice],
];

function pairCases(): void {
  it.each(PAIRS)('%s, 20 rondas', (_name, round) => repeat(round), ROUND_TIMEOUT);
}

describe('pares de acciones de despacho a la vez sobre el mismo pedido', pairCases);

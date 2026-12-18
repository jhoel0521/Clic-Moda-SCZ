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
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';
import { seedDeskOrder } from './orders-sql.js';

// Un reloj fijo: la prueba de los pasos lo avanza 5 horas entre «preparado» y «entregado».
const START = new Date('2026-12-02T10:00:00.000Z');
const clock = new FakeClock(START);
const ADDRESS = 'Calle Sucre 123';

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const post = (path: string, token: string) => call(app, 'post', path, token);
const put = (id: string, token: string, body: object) =>
  call(app, 'put', `/orders/${id}/delivery`, token, body);
const rowOf = async (id: string) =>
  (await db().query('SELECT * FROM orders WHERE id = $1', [id]))[0];
const idOf = async (token: string): Promise<string> =>
  (await call(app, 'get', '/auth/me', token)).body.id;

// Un pedido sembrado con SQL: `PAID` de recojo por preparar, salvo lo que diga la prueba.
async function seed(over: Partial<DeskOrderSpec> = {}): Promise<string> {
  const spec = deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', paidAt: at(0), ...over });
  return (await seedDeskOrder(db(), spec)).id;
}

async function preparedThenDelivered(): Promise<void> {
  const id = await seed();
  const despacho = await idOf(tokens.despacho);
  const preparedAt = clock.now();

  await post(`/orders/${id}/prepared`, tokens.despacho).expect(200);
  clock.advance(5 * 3_600_000);
  const res = await post(`/orders/${id}/delivered`, tokens.despacho).expect(200);

  expect(res.body).toMatchObject({ status: 'PAID', deliveryStatus: 'DELIVERED' });
  expect(res.body).toMatchObject({ preparedBy: despacho, deliveredBy: despacho });
  expect(res.body.preparedAt).toBe(preparedAt.toISOString());
  expect(res.body.deliveredAt).toBe(new Date(preparedAt.getTime() + 5 * 3_600_000).toISOString());
  expect(await rowOf(id)).toMatchObject({ status: 'PAID', delivery_status: 'DELIVERED' });
}

async function preparedTwice(): Promise<void> {
  const id = await seed();

  const first = await post(`/orders/${id}/prepared`, tokens.despacho).expect(200);
  const second = await post(`/orders/${id}/prepared`, tokens.atencion).expect(200);

  expect(second.body.preparedBy).toBe(await idOf(tokens.despacho));
  expect(second.body).toEqual(first.body);
}

async function deliveredAtTheSameTime(): Promise<void> {
  const id = await seed({ deliveryStatus: 'PREPARED' });

  const both = await Promise.all([
    post(`/orders/${id}/delivered`, tokens.despacho),
    post(`/orders/${id}/delivered`, tokens.atencion),
  ]);

  expect(both.map((res) => res.status)).toEqual([200, 200]);
  const row = await rowOf(id);
  expect(row.delivery_status).toBe('DELIVERED');
  expect(both.map((res) => res.body.deliveredBy)).toEqual([row.delivered_by, row.delivered_by]);
}

async function homeThroughTheRoad(): Promise<void> {
  const id = await seed({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS });
  const despacho = await idOf(tokens.despacho);
  const times: Date[] = [];

  for (const step of ['prepared', 'sent', 'delivered']) {
    clock.advance(3_600_000);
    times.push(clock.now());
    await post(`/orders/${id}/${step}`, tokens.despacho).expect(200);
  }

  const res = await call(app, 'get', `/orders/${id}`, tokens.despacho).expect(200);
  expect(res.body).toMatchObject({ status: 'PAID', deliveryStatus: 'DELIVERED' });
  expect(res.body).toMatchObject({ sentBy: despacho, deliveredBy: despacho });
  expect([res.body.preparedAt, res.body.sentAt, res.body.deliveredAt]).toEqual(
    times.map((time) => time.toISOString())
  );
}

async function pickupNeverLeaves(): Promise<void> {
  const ready = await seed({ deliveryStatus: 'PREPARED' });
  const ids = [ready, await seed({ deliveryStatus: 'DELIVERED' })];
  const before = await Promise.all(ids.map(rowOf));

  for (const id of ids) {
    const res = await post(`/orders/${id}/sent`, tokens.despacho).expect(409);
    expect(res.body).toMatchObject({ statusCode: 409, error: 'ORDER_TRANSITION_CONFLICT' });
  }

  expect(await Promise.all(ids.map(rowOf))).toEqual(before);
}

async function preparedAfterDelivered(): Promise<void> {
  const id = await seed({ deliveryStatus: 'DELIVERED' });
  const kept = ['delivery_status', 'prepared_at', 'prepared_by', 'delivered_at', 'delivered_by'];
  const before = await rowOf(id);

  const res = await post(`/orders/${id}/prepared`, tokens.atencion).expect(200);

  expect(res.body.deliveryStatus).toBe('DELIVERED');
  const after = await rowOf(id);
  for (const column of kept) expect(after[column]).toEqual(before[column]);
}

async function sentTwiceInARow(): Promise<void> {
  const ready = { deliveryMode: 'DELIVERY' as const, deliveryAddress: ADDRESS };
  const id = await seed({ ...ready, deliveryStatus: 'PREPARED' });

  const first = await post(`/orders/${id}/sent`, tokens.despacho).expect(200);
  const second = await post(`/orders/${id}/sent`, tokens.atencion).expect(200);

  expect(first.body).toMatchObject({ deliveryStatus: 'SENT', sentBy: await idOf(tokens.despacho) });
  expect(typeof first.body.sentAt).toBe('string');
  expect(second.body).toMatchObject({ sentBy: first.body.sentBy, sentAt: first.body.sentAt });
}

describe('«salió» y el recorrido a domicilio', () => {
  it('DL «Home delivery goes through the road»: preparado, salió y entregado', homeThroughTheRoad);
  it(
    'DL «Pickup never leaves»: «salió» sobre un recojo listo y uno entregado da 409',
    pickupNeverLeaves
  );
  it('DL «Prepared after delivered»: 200 y los pasos no cambian', preparedAfterDelivered);
  it('DL «Handed to Yango»: salió con su hora y persona, y repetirlo da 200', sentTwiceInARow);
});

describe('pasos de entrega de un pedido pagado', () => {
  it('DL «Prepared then delivered»: Despacho, con las horas del reloj', preparedThenDelivered);
  it('DL «Prepared twice»: dos personas, 200 y queda la primera', preparedTwice);
  it('DL «Delivered twice at the same time»: dos 200 y una sola persona', deliveredAtTheSameTime);
});

async function missingAddress(): Promise<void> {
  const id = await seed({ deliveryMode: 'DELIVERY' });

  const res = await post(`/orders/${id}/prepared`, tokens.despacho).expect(409);

  expect(res.body).toMatchObject({ statusCode: 409, error: 'DELIVERY_ADDRESS_MISSING' });
  expect(await rowOf(id)).toMatchObject({ delivery_status: 'PENDING', prepared_at: null });
}

async function addressThenPrepared(): Promise<void> {
  const id = await seed({ deliveryMode: 'DELIVERY' });

  const saved = await put(id, tokens.atencion, {
    deliveryMode: 'DELIVERY',
    address: '  Calle Sucre 123,   Equipetrol ',
  }).expect(200);
  const prepared = await post(`/orders/${id}/prepared`, tokens.despacho).expect(200);

  expect(saved.body).toMatchObject({ status: 'PAID', deliveryMode: 'DELIVERY' });
  expect(saved.body.contact.deliveryAddress).toBe('Calle Sucre 123, Equipetrol');
  expect(prepared.body).toMatchObject({ deliveryStatus: 'PREPARED' });
  expect((await rowOf(id)).delivery_address).toBe('Calle Sucre 123, Equipetrol');
}

async function skippingAStep(): Promise<void> {
  const pending = await seed();
  const home = await seed({
    ...{ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS, deliveryStatus: 'PREPARED' },
  });

  for (const id of [pending, home]) {
    const res = await post(`/orders/${id}/delivered`, tokens.despacho).expect(409);
    expect(res.body).toMatchObject({ statusCode: 409, error: 'ORDER_TRANSITION_CONFLICT' });
  }

  expect((await rowOf(pending)).delivery_status).toBe('PENDING');
  expect((await rowOf(home)).delivery_status).toBe('PREPARED');
}

async function unpaidOrder(): Promise<void> {
  const id = await seed({ status: 'CONFIRMING' });
  const before = await rowOf(id);

  for (const path of ['prepared', 'sent', 'delivered']) {
    const res = await post(`/orders/${id}/${path}`, tokens.atencion).expect(409);
    expect(res.body.error).toBe('ORDER_TRANSITION_CONFLICT');
  }
  expect(await rowOf(id)).toEqual(before);
}

describe('rechazos de los pasos', () => {
  it('DL «Home delivery without address»: 409 DELIVERY_ADDRESS_MISSING', missingAddress);
  it('DL «Address of a home delivery»: se limpia y después se prepara', addressThenPrepared);
  it(
    'DL «Skipping a step»: «entregado» sobre uno por preparar y sobre un domicilio listo, 409',
    skippingAStep
  );
  it('DL «Unpaid order»: un pedido CONFIRMING da 409 y nada cambia', unpaidOrder);
});

async function dispatchOnUnpaid(): Promise<void> {
  const id = await seed({ status: 'RESERVED' });
  const before = await rowOf(id);
  const runs = [
    post(`/orders/${id}/prepared`, tokens.despacho),
    post(`/orders/${id}/delivered`, tokens.despacho),
    put(id, tokens.despacho, { deliveryMode: 'PICKUP' }),
  ];

  for (const res of await Promise.all(runs)) {
    expect([res.status, res.body.error]).toEqual([404, 'ORDER_NOT_FOUND']);
  }
  expect(await rowOf(id)).toEqual(before);
}

async function setBeforePayment(): Promise<void> {
  const lines = [{ variantId: await stockedVariant(app, 5), units: 1 }];
  const id = await placeTestOrder(app, { lines });
  await bringOrderTo(app, id, 'RESERVED');

  const res = await put(id, tokens.atencion, { deliveryMode: 'DELIVERY', address: ADDRESS });

  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ status: 'RESERVED', deliveryStatus: 'PENDING' });
  expect(res.body.contact.deliveryAddress).toBe(ADDRESS);
  expect(res.body.lines[0]).toMatchObject({ reservationStatus: 'ACTIVE' });
  expect(typeof res.body.lines[0].expiresAt).toBe('string');
}

describe('modalidad y dirección de entrega', () => {
  it('DL «Dispatch on an unpaid order»: las tres rutas dan 404 y nada cambia', dispatchOnUnpaid);
  it('DL «Delivery set before payment»: 200 con la reserva en las líneas', setBeforePayment);
});

async function invalidBodies(): Promise<void> {
  const id = await seed();
  const before = await rowOf(id);
  const fieldsOf = async (body: object): Promise<string[]> => {
    const res = await put(id, tokens.atencion, body).expect(422);
    return res.body.issues.map((issue: { field: string }) => issue.field);
  };

  expect(await fieldsOf({ deliveryMode: 'DELIVERY', address: 'abc' })).toEqual(['address']);
  expect(await fieldsOf({ deliveryMode: 'DELIVERY' })).toEqual(['address']);
  expect(await fieldsOf({ deliveryMode: 'MOTO', address: ADDRESS })).toEqual(['deliveryMode']);
  expect(await fieldsOf({ address: ADDRESS })).toEqual(['deliveryMode']);
  expect(await rowOf(id)).toEqual(before);
}

async function pickupIgnoresAddress(): Promise<void> {
  const id = await seed({ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS });

  const res = await put(id, tokens.despacho, { deliveryMode: 'PICKUP', address: ADDRESS });

  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ deliveryMode: 'PICKUP', contact: { deliveryAddress: null } });
  expect((await rowOf(id)).delivery_address).toBeNull();
}

async function deliveredOrderRefusesEdit(): Promise<void> {
  const id = await seed({ deliveryStatus: 'DELIVERED' });
  const before = await rowOf(id);

  const res = await put(id, tokens.atencion, { deliveryMode: 'DELIVERY', address: ADDRESS });

  expect([res.status, res.body.error]).toEqual([409, 'ORDER_TRANSITION_CONFLICT']);
  expect(await rowOf(id)).toEqual(before);
}

describe('validación y cierre de la entrega', () => {
  it('DL «Address too short or missing» y «Unknown mode»: 422 y nada cambia', invalidBodies);
  it('DL «Pickup ignores the address» y «Switch to pickup»: queda de recojo', pickupIgnoresAddress);
  it('DL «Delivered order»: 409 y nada cambia', deliveredOrderRefusesEdit);
});

async function staffReadsDelivered(): Promise<void> {
  const id = await seed({
    ...{ deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS, deliveryStatus: 'DELIVERED' },
    deliveredAt: at(300),
  });

  const res = await call(app, 'get', `/orders/${id}`, tokens.despacho).expect(200);

  expect(res.body).toMatchObject({ status: 'PAID', deliveryStatus: 'DELIVERED' });
  expect(res.body.contact.deliveryAddress).toBe(ADDRESS);
  expect(res.body.deliveredAt).toBe(at(300).toISOString());
  for (const key of ['preparedBy', 'deliveredBy'])
    expect(res.body[key]).toEqual(expect.any(String));
}

// Dos cambios a la vez: cada respuesta trae SU modalidad y SU dirección, nunca una mezcla.
async function twoEditsAtOnce(): Promise<void> {
  const id = await seed();

  const [pickup, home] = await Promise.all([
    put(id, tokens.atencion, { deliveryMode: 'PICKUP' }),
    put(id, tokens.despacho, { deliveryMode: 'DELIVERY', address: ADDRESS }),
  ]);

  expect([pickup.status, home.status]).toEqual([200, 200]);
  expect(pickup.body).toMatchObject({ deliveryMode: 'PICKUP', contact: { deliveryAddress: null } });
  expect(home.body).toMatchObject({
    deliveryMode: 'DELIVERY',
    contact: { deliveryAddress: ADDRESS },
  });
  const row = await rowOf(id);
  expect([row.delivery_mode, row.delivery_address]).toEqual(
    row.delivery_mode === 'PICKUP' ? ['PICKUP', null] : ['DELIVERY', ADDRESS]
  );
}

describe('lectura del personal y cambios a la vez', () => {
  it('DL «Staff reads a delivered order»: pasos, horas y dirección', staffReadsDelivered);
  it('dos cambios a la vez no mezclan la modalidad con la dirección', twoEditsAtOnce);
});

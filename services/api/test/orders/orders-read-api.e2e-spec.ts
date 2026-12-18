import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { orderBody, postOrder, unit } from '../support/orders-api.js';
import { bringOrderTo } from '../support/orders.js';
import { OrderCode } from '../../src/orders/domain/value-objects/order-code.vo.js';
import { drainAll, stockedVariant } from '../support/work.js';
import { at, deskOrder } from '../../src/orders/testing/order-desk.reader.contract.js';
import {
  insertDescribedVariant,
  insertRefund,
  seedAccountOrder,
  seedDeskOrder,
} from './orders-sql.js';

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
const get = (id: string, token: string = tokens.atencion) =>
  request(app.getHttpServer()).get(`/orders/${id}`).set('Authorization', `Bearer ${token}`);

const CONTACT = {
  customer: { phone: '+59170000021', name: 'Ana' },
  recipientName: 'Luis',
};

// Crea un pedido con nombre de clienta y de quien recibe, lo deja en `RESERVED` y devuelve su id.
async function reservedOrder(): Promise<string> {
  const variantId = await stockedVariant(app, 5);
  const body = orderBody(variantId, CONTACT);
  const created = await postOrder(app, tokens.atencion, body).expect(202);
  await drainAll(app);
  return created.body.id;
}

const contactOf = {
  customerPhone: '+59170000021',
  customerName: 'Ana',
  recipientName: 'Luis',
  recipientPhone: null,
  deliveryAddress: null,
  city: null,
};

async function dispatchReadsPaid(): Promise<void> {
  const orderId = await reservedOrder();
  await bringOrderTo(app, orderId, 'PAID');

  const res = await get(orderId, tokens.despacho).expect(200);

  expect(res.body).toMatchObject({ id: orderId, status: 'PAID', contact: contactOf });
  expect(res.body).toMatchObject({
    deliveryStatus: 'PENDING',
    preparedAt: null,
    deliveredBy: null,
  });
  expect(res.body.contact).toHaveProperty('deliveryAddress', null);
  expect(res.body.number).toBeGreaterThan(0);
  expect(res.body.lines).toHaveLength(1);
}

async function dispatchReadsUnpaid(): Promise<void> {
  const orderId = await reservedOrder();

  const res = await get(orderId, tokens.despacho).expect(404);

  expect(res.body).toMatchObject({ statusCode: 404, error: 'ORDER_NOT_FOUND' });
}

async function staffSeesContact(): Promise<void> {
  const orderId = await reservedOrder();

  const res = await get(orderId).expect(200);

  expect(res.body.contact).toEqual(contactOf);
  expect(res.body.totalCents).toBe(10000);
}

async function frozenReservation(): Promise<void> {
  const orderId = await reservedOrder();
  await bringOrderTo(app, orderId, 'CONFIRMING');

  const res = await get(orderId).expect(200);

  expect(res.body.status).toBe('CONFIRMING');
  expect(res.body.lines[0]).toMatchObject({ status: 'ACTIVE', reservationStatus: 'FROZEN' });
  expect(res.body.lines[0].frozenUntil).toBeNull();
}

describe('GET /orders/:id: roles y contacto', () => {
  it('OL «Dispatch reads a paid order»: 200 con las líneas y el contacto', dispatchReadsPaid);
  it('OL «Dispatch reads an unpaid order»: 404 ORDER_NOT_FOUND', dispatchReadsUnpaid);
  it('OL «Staff route shows the contact»: teléfono, nombres y total', staffSeesContact);
  it('OL «Frozen reservation on an active line»: línea ACTIVE y reserva FROZEN', frozenReservation);
});

const TOP_LEVEL = [
  ...['id', 'number', 'code', 'status', 'source', 'deliveryMode', 'ref', 'customerId', 'createdBy'],
  ...['attempt', 'totalCents', 'paymentClaimedAt', 'paymentClaimedBy', 'paidAt', 'rejectReason'],
  ...['expireReason', 'attentionReason', 'createdAt', 'updatedAt', 'lines', 'contact'],
  ...['deliveryStatus', 'preparedAt', 'preparedBy', 'deliveredAt', 'deliveredBy'],
  ...['sentAt', 'sentBy', 'returnedAt', 'returnedBy', 'returnReason', 'returnedLines', 'pickupAt'],
  ...['note', 'tracking', 'returnNote', 'problem', 'restock', 'refunds'],
];
const LINE_KEYS = [
  ...['lineNo', 'variantId', 'sku', 'units', 'priceCents', 'status'],
  ...['reservationStatus', 'expiresAt', 'frozenUntil', 'saleFailed', 'salePending'],
  ...['productName', 'slug', 'size', 'color', 'photo', 'location', 'outUnits'],
];

async function myId(): Promise<string> {
  const me = await request(app.getHttpServer())
    .get('/auth/me')
    .set('Authorization', `Bearer ${tokens.atencion}`);
  return me.body.id;
}

// Un pedido recién reservado: sin paso de entrega, horas, personas, notas ni problema, y sin dirección en la raíz.
function expectNoDeliveryYet(body: object): void {
  expect(body).toMatchObject({ deliveryStatus: 'PENDING', preparedAt: null, preparedBy: null });
  expect(body).toMatchObject({ deliveredAt: null, deliveredBy: null });
  expect(body).toMatchObject({ sentAt: null, returnedAt: null, pickupAt: null, returnedLines: [] });
  expect(body).toMatchObject({ note: null, tracking: null, returnNote: null, problem: null });
  expect(body).toMatchObject({ restock: [], refunds: [] });
  expect(body).not.toHaveProperty('deliveryAddress');
}

async function shapeOfReserved(): Promise<void> {
  const [a, b] = [await stockedVariant(app, 5), await stockedVariant(app, 5)];
  const body = orderBody(a, { ...CONTACT, lines: [unit(a), unit(b)] });
  const created = await postOrder(app, tokens.atencion, body).expect(202);
  await drainAll(app);

  const res = await get(created.body.id).expect(200);

  expect(Object.keys(res.body).sort()).toEqual([...TOP_LEVEL].sort());
  expect(res.body).toMatchObject({ createdBy: await myId(), attempt: 1, totalCents: 20000 });
  expect(res.body).toMatchObject({ status: 'RESERVED', source: 'STAFF', ref: null });
  expect(res.body).toMatchObject({ paymentClaimedAt: null, paymentClaimedBy: null, paidAt: null });
  expect(res.body).toMatchObject({ rejectReason: null, expireReason: null, attentionReason: null });
  expectNoDeliveryYet(res.body);
  for (const line of res.body.lines) {
    expect(Object.keys(line).sort()).toEqual([...LINE_KEYS].sort());
    expect(line).toMatchObject({
      status: 'ACTIVE',
      reservationStatus: 'ACTIVE',
      frozenUntil: null,
      saleFailed: false,
      salePending: false,
    });
    expect(typeof line.expiresAt).toBe('string');
  }
}

async function unknownOrder(): Promise<void> {
  const res = await get(randomUUID()).expect(404);

  expect(res.body).toMatchObject({ statusCode: 404, error: 'ORDER_NOT_FOUND' });
  expect(await db().query('SELECT 1 FROM orders')).toHaveLength(0);
}

describe('GET /orders/:id: forma y errores', () => {
  it('OL «Shape of a reserved order»: todos los campos de D11', shapeOfReserved);
  it('OL «Error bodies» al consultar: 404 con ORDER_NOT_FOUND', unknownOrder);
});

async function staffCode(): Promise<void> {
  const orderId = await reservedOrder();

  const res = await get(orderId).expect(200);

  expect(res.body.code).toBe(OrderCode.fromNumber(Number(res.body.number)).toString());
}

const setSequence = (value: number) =>
  db().query(`SELECT setval(pg_get_serial_sequence('orders','number'), ${value})`);

async function codeAfterGap(): Promise<void> {
  await setSequence(40);
  const first = await get(await reservedOrder()).expect(200);
  await setSequence(42);
  const second = await get(await reservedOrder()).expect(200);

  expect([first.body.code, second.body.code]).toEqual(['A-0041', 'A-0043']);
}

describe('GET /orders/:id: código del pedido', () => {
  it('OC «Staff response»: trae el código de su número', staffCode);
  it('OC «A gap in the numbers»: A-0041 y A-0043 sin A-0042', codeAfterGap);
});

async function webOrderWithoutLinkCode(): Promise<void> {
  const seeded = await seedAccountOrder(db(), {
    accountId: null,
    status: 'RESERVED',
    source: 'WEB',
  });

  const res = await get(seeded.id).expect(200);

  expect(res.body).not.toHaveProperty('linkCode');
  expect(JSON.stringify(res.body)).not.toContain(seeded.linkCode);
}

describe('GET /orders/:id: código de enlace', () => {
  it(
    'LK «Order read by the team»: Atención lee un pedido WEB sin su código',
    webOrderWithoutLinkCode
  );
});

const SANDALIA = {
  ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
  photos: [
    { position: 0, alt: 'Sandalia Mia negra', revision: 2, published: true, color: 'Negro' },
    { position: 1, alt: 'Sandalia Mia beige', revision: 3, published: true, color: 'Beige' },
  ],
};

// Una variante descrita («Sandalia Mia», talla 37, beige, con foto) con stock; devuelve su id.
async function describedVariant(): Promise<string> {
  const variantId = await insertDescribedVariant(db(), SANDALIA);
  await db().query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 5)', [variantId]);
  return variantId;
}

async function describedOrder(): Promise<string> {
  const body = orderBody(await describedVariant());
  const created = await postOrder(app, tokens.atencion, body).expect(202);
  await drainAll(app);
  return created.body.id;
}

async function readDescribed(): Promise<void> {
  const res = await get(await describedOrder()).expect(200);

  const photo = await db().query("SELECT id FROM media_assets WHERE alt = 'Sandalia Mia beige'");
  expect(res.body.lines[0]).toMatchObject({
    ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
    photo: { id: photo[0].id, revision: 3 },
  });
}

async function confirmDescribed(): Promise<void> {
  const orderId = await describedOrder();
  const before = await get(orderId).expect(200);

  const res = await request(app.getHttpServer())
    .post(`/orders/${orderId}/confirm-payment`)
    .set('Authorization', `Bearer ${tokens.atencion}`)
    .expect(202);
  await drainAll(app);

  expect(res.body.code).toBe(before.body.code);
  expect(res.body.lines[0]).toMatchObject({
    ...{ productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37', color: 'Beige' },
    photo: before.body.lines[0].photo,
  });
}

describe('GET /orders/:id: líneas descritas', () => {
  it('OL «Read a described order»: nombre, slug, talla, color y foto', readDescribed);
  it('OL «Confirming returns the described order»: mismo código y líneas', confirmDescribed);
});

// Un pedido pagado de dos pares: la devolución 1 aparta el segundo par y lo vuelve a la venta; la 2 es un
// pago de más ya devuelto por QR, con su nota.
async function orderWithRefunds(): Promise<string> {
  const pair = (sku: string) => ({
    ...{
      sku,
      productName: `Producto ${sku}`,
      units: 1,
      priceCents: 28000,
      status: 'SOLD' as const,
    },
  });
  const lines = [pair('SAN-37'), pair('BOT-38')];
  const spec = deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', paidAt: at(0), lines });
  const { id } = await seedDeskOrder(db(), spec);
  const pairs = { kind: 'PAIRS' as const, amountCents: 28000, note: null };
  // Abierta ahora: su par aún no entra, y a los 10 minutos ya sería `FAILED`.
  await insertRefund(db(), {
    ...{ orderId: id, no: 1, ...pairs },
    lines: [{ lineNo: 2, units: 1, restock: true }],
  });
  const extra = { status: 'DONE' as const, method: 'QR' as const, doneNote: 'Devuelto por QR' };
  await insertRefund(db(), { orderId: id, no: 2, ...extra, lastKey: randomUUID() });
  return id;
}

async function staffReadsRefunds(): Promise<void> {
  const id = await orderWithRefunds();

  const res = await get(id, tokens.despacho).expect(200);

  expect(res.body.refunds.map((refund: { no: number }) => refund.no)).toEqual([1, 2]);
  expect(res.body.refunds[0]).toMatchObject({ kind: 'PAIRS', status: 'DUE', amountCents: 28000 });
  expect(res.body.refunds[0].lines).toEqual([
    { lineNo: 2, units: 1, restock: true, state: 'PENDING' },
  ]);
  const done = { status: 'DONE', method: 'QR', doneNote: 'Devuelto por QR' };
  expect(res.body.refunds[1]).toMatchObject(done);
  expect(res.body.lines.map((line: { outUnits: number }) => line.outUnits)).toEqual([0, 1]);
  expect(JSON.stringify(res.body)).not.toContain('lastKey');
}

describe('GET /orders/:id: devoluciones', () => {
  it(
    'OR «Staff reads an order with two refunds»: refunds, outUnits y sin lastKey',
    staffReadsRefunds
  );
});

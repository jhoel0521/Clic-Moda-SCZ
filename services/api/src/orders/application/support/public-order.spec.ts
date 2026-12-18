import type { OrderLineResult, OrderResult } from '../dtos/order.dtos.js';
import type { LineDescription } from '../ports/line-descriptions.port.js';
import type { AccountOrderRow } from '../../domain/account-orders.reader.port.js';
import { toPublicOrder, earliestActiveExpiry, publicOrderFrom } from './public-order.js';
import { publicPhoto } from './public-photo.js';

const ALLOWED_ORDER = ['id', 'code', 'linkCode', 'status', 'deliveryMode', 'deliveryStatus'];
const ALLOWED_TIMES = ['totalCents', 'expiresAt'];
const ALLOWED_LINE = ['lineNo', 'productName', 'slug', 'size', 'color', 'sku', 'units'];
const ALLOWED_KEYS = new Set([
  ...[...ALLOWED_ORDER, ...ALLOWED_TIMES, 'createdAt', 'lines', ...ALLOWED_LINE],
  ...['priceCents', 'status', 'photo', 'alt', 'thumb', 'card'],
  ...['refunds', 'cents', 'at'],
]);
const FORBIDDEN = ['phone', 'name', 'customerId', 'number', 'ref', 'recipientName'];
const FORBIDDEN_MORE = [
  ...['attentionReason', 'createdBy', 'paidAt', 'rejectReason', 'expireReason'],
  ...['deliveryAddress', 'preparedAt', 'preparedBy', 'deliveredAt', 'deliveredBy'],
];

// Lo nuevo de la entrega y de los cierres: solo lo ve el personal (D5).
const STAFF_ONLY = [
  ...['sentAt', 'sentBy', 'returnedAt', 'returnedBy', 'returnReason', 'returnedLines', 'pickupAt'],
  ...['city', 'recipientPhone', 'note', 'tracking', 'problem', 'returnNote', 'location', 'restock'],
];

const at = (time: string): Date => new Date(`2026-12-08T${time}:00.000Z`);

function lineOf(lineNo: number, expiresAt: Date | null): OrderLineResult {
  return {
    ...{ lineNo, variantId: `variant-${lineNo}`, sku: `SKU-${lineNo}`, units: 1 },
    ...{ priceCents: 28000, status: 'ACTIVE', frozenUntil: null, expiresAt },
    ...{ reservationStatus: expiresAt ? 'ACTIVE' : null, saleFailed: false, salePending: false },
  };
}

function orderOf(
  lines: OrderLineResult[],
  status: OrderResult['status'] = 'RESERVED'
): OrderResult {
  return {
    ...{ id: 'order-1', number: 12, code: 'A-0012', linkCode: '7K3M9QX2AB', status, source: 'WEB' },
    ...{ deliveryMode: 'PICKUP', ref: 'REF-1', customerId: 'customer-1', createdBy: null },
    ...{ attempt: 1, totalCents: 28000, paymentClaimedAt: at('19:11'), paymentClaimedBy: 'staff' },
    ...{
      paidAt: null,
      rejectReason: null,
      expireReason: null,
      attentionReason: 'PAYMENT_TO_CONFIRM',
    },
    ...{ deliveryStatus: 'PENDING', preparedAt: null, preparedBy: null },
    ...{ deliveredAt: null, deliveredBy: null, sentAt: null, sentBy: null, pickupAt: null },
    ...{ returnedAt: null, returnedBy: null, returnReason: null, returnedLines: [] },
    ...{ createdAt: at('19:10'), updatedAt: at('19:12'), lines },
  };
}

function descriptionOf(lineNo: number, withPhoto: boolean): LineDescription {
  return {
    ...{ variantId: `variant-${lineNo}`, productName: 'Sandalia Mia', slug: 'sandalia-mia' },
    ...{ size: '37', color: 'Beige' },
    photo: withPhoto ? { id: 'img-1', revision: 3, alt: 'Sandalia Mia beige' } : null,
  };
}

// Todas las claves de un valor, también las de sus objetos y listas anidados.
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object' || value instanceof Date) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
}

function linkCodeCases(): void {
  it('WC «Link code in the public view»: la vista pública lleva el código de enlace del pedido', () => {
    const view = toPublicOrder(orderOf([lineOf(1, null)]), new Map(), []);

    expect(view.linkCode).toBe('7K3M9QX2AB');
  });
}

function whitelistCases(): void {
  it('WC «Allowed keys only»: solo las claves permitidas, también las anidadas', () => {
    const lines = [lineOf(1, at('15:40')), lineOf(2, at('15:42'))];
    const descriptions = new Map([1, 2].map((n) => [`variant-${n}`, descriptionOf(n, true)]));

    const keys = keysOf(toPublicOrder(orderOf(lines), descriptions, []));

    expect(keys.filter((key) => !ALLOWED_KEYS.has(key))).toEqual([]);
    expect(keys.filter((key) => [...FORBIDDEN, ...FORBIDDEN_MORE].includes(key))).toEqual([]);
    expect(Object.keys(toPublicOrder(orderOf(lines), descriptions, [])).sort()).toEqual(
      [...ALLOWED_ORDER, ...ALLOWED_TIMES, 'createdAt', 'lines', 'refunds'].sort()
    );
  });

  it('WC «Delivery step in the public view»: el paso sale y sus horas, personas y dirección no', () => {
    const done = {
      ...{ deliveryStatus: 'DELIVERED' as const, preparedAt: at('20:00'), preparedBy: 'staff-1' },
      ...{ deliveredAt: at('21:00'), deliveredBy: 'staff-2' },
    };
    const order = { ...orderOf([lineOf(1, null)], 'PAID'), ...done };

    const view = toPublicOrder(order, new Map(), []);

    expect(view.deliveryStatus).toBe('DELIVERED');
    expect(keysOf(view).filter((key) => FORBIDDEN_MORE.includes(key))).toEqual([]);
    expect(JSON.stringify(view)).not.toMatch(/staff-1|staff-2/);
  });
}

function staffOnlyCases(): void {
  it('OD «The new data never leaves staff routes»: ni las claves ni los valores salen', () => {
    const closed = {
      ...{ deliveryStatus: 'RETURNED' as const, sentAt: at('20:00'), sentBy: 'staff-3' },
      ...{ returnedAt: at('21:00'), returnedBy: 'staff-4', returnReason: 'PAIR_DAMAGED' as const },
      ...{ returnedLines: [1], pickupAt: at('22:00') },
    };
    const order = { ...orderOf([lineOf(1, null)], 'PAID'), ...closed };

    const view = toPublicOrder(order, new Map(), []);

    expect(keysOf(view).filter((key) => STAFF_ONLY.includes(key))).toEqual([]);
    expect(JSON.stringify(view)).not.toMatch(/staff-3|staff-4|PAIR_DAMAGED/);
    expect(view.deliveryStatus).toBe('RETURNED');
  });
}

// Las claves de una devolución que solo ve el personal (order-refunds D4).
const REFUND_STAFF_ONLY = [
  ...['kind', 'amountCents', 'returnedCents', 'method', 'note', 'doneNote', 'voidNote'],
  ...['openedBy', 'doneBy', 'voidedBy', 'afterDelivery', 'lastKey', 'outUnits', 'no'],
];

// Una devolución `DUE` de 20000, una `DONE` de 28000 registrada por 25000 por QR con nota y una `VOID`.
const REFUNDS = [
  ...[{ no: 1, status: 'DUE' as const, returnedCents: null, doneAt: null }],
  ...[{ no: 2, status: 'DONE' as const, returnedCents: 25000, doneAt: at('18:00') }],
  ...[{ no: 3, status: 'VOID' as const, returnedCents: null, doneAt: null }],
];

function refundCases(): void {
  it('WC «Refund in the public view»: dos, sin la VOID, con cents y at solo en la DONE', () => {
    const order = orderOf([lineOf(1, null)], 'PAID');
    const staff = { kind: 'EXTRA', method: 'QR', doneNote: 'Pagó 250', doneBy: 'staff-5' };
    const refunds = REFUNDS.map((refund) => ({ ...refund, ...staff, lastKey: 'clave-9' }));

    const view = toPublicOrder(order, new Map(), refunds);

    expect(view.refunds).toEqual([
      { status: 'DUE', cents: null, at: null },
      { status: 'DONE', cents: 25000, at: at('18:00') },
    ]);
    expect(keysOf(view).filter((key) => REFUND_STAFF_ONLY.includes(key))).toEqual([]);
    expect(JSON.stringify(view)).not.toMatch(/EXTRA|"QR"|Pagó 250|staff-5|clave-9/);
  });

  it('WC «New order»: sin devoluciones, refunds es una lista vacía', () => {
    expect(toPublicOrder(orderOf([lineOf(1, null)]), new Map(), []).refunds).toEqual([]);
  });
}

function lineNameCases(): void {
  it('una línea sin descripción sale con su SKU como nombre', () => {
    const view = toPublicOrder(orderOf([lineOf(1, null)]), new Map(), []);

    expect(view.lines[0]).toMatchObject({ productName: 'SKU-1', slug: null, photo: null });
  });
}

function photoCases(): void {
  it('WC «Line photo»: URL exactas de la tienda y null sin foto', () => {
    expect(publicPhoto({ id: 'img-1', revision: 3, alt: 'Sandalia Mia beige' })).toEqual({
      alt: 'Sandalia Mia beige',
      thumb: '/m/img-1/thumb-3.webp',
      card: '/m/img-1/card-3.webp',
    });
    expect(publicPhoto(null)).toBeNull();
  });

  it('la vista lleva la foto de la línea o null', () => {
    const descriptions = new Map([['variant-1', descriptionOf(1, false)]]);

    expect(toPublicOrder(orderOf([lineOf(1, null)]), descriptions, []).lines[0]?.photo).toBeNull();
  });
}

function expiryCases(): void {
  it('WC «Reserved order with two lines»: el menor vencimiento', () => {
    const lines = [lineOf(1, at('15:42')), lineOf(2, at('15:40'))];

    expect(earliestActiveExpiry(lines)).toEqual(at('15:40'));
    expect(toPublicOrder(orderOf(lines), new Map(), []).expiresAt).toEqual(at('15:40'));
  });

  it('WC «Paid order»: sin reservas activas expiresAt es null', () => {
    const lines = [{ ...lineOf(1, null), reservationStatus: 'SOLD' as const }];

    expect(earliestActiveExpiry(lines)).toBeNull();
    expect(toPublicOrder(orderOf(lines, 'PAID'), new Map(), []).expiresAt).toBeNull();
  });
}

function rowCases(): void {
  it('publicOrderFrom: las mismas claves que toPublicOrder y el total como suma de las líneas', () => {
    const lines = [1, 2].map((n) => ({
      ...{ lineNo: n, variantId: `variant-${n}`, sku: `SKU-${n}`, units: n },
      ...{ priceCents: 10000, status: 'ACTIVE' as const },
    }));
    const row: AccountOrderRow = {
      ...{ id: 'order-1', linkCode: '7K3M9QX2AB', number: 12, status: 'RESERVED' },
      deliveryMode: 'PICKUP',
      ...{ deliveryStatus: 'PENDING', createdAt: at('19:10'), expiresAt: at('19:40'), lines },
    };

    const view = publicOrderFrom(row, new Map([['variant-1', descriptionOf(1, true)]]));

    expect(view).toMatchObject({ id: 'order-1', code: 'A-0012', totalCents: 30000 });
    expect(view.linkCode).toBe('7K3M9QX2AB');
    expect(view.expiresAt).toEqual(at('19:40'));
    expect(keysOf(view).filter((key) => !ALLOWED_KEYS.has(key))).toEqual([]);
    expect(view.lines.map((line) => line.productName)).toEqual(['Sandalia Mia', 'SKU-2']);
  });
}

describe('Vista pública del pedido', () => {
  whitelistCases();
  linkCodeCases();
  staffOnlyCases();
  refundCases();
  lineNameCases();
  photoCases();
  expiryCases();
  rowCases();
});

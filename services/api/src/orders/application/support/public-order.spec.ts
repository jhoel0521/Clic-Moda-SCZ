import type { OrderLineResult, OrderResult } from '../dtos/order.dtos.js';
import type { LineDescription } from '../ports/line-descriptions.port.js';
import { toPublicOrder, earliestActiveExpiry } from './public-order.js';
import { publicPhoto } from './public-photo.js';

const ALLOWED_ORDER = ['id', 'code', 'status', 'deliveryMode', 'totalCents', 'expiresAt'];
const ALLOWED_LINE = ['lineNo', 'productName', 'slug', 'size', 'color', 'sku', 'units'];
const ALLOWED_KEYS = new Set([
  ...[...ALLOWED_ORDER, 'createdAt', 'lines', ...ALLOWED_LINE],
  ...['priceCents', 'status', 'photo', 'alt', 'thumb', 'card'],
]);
const FORBIDDEN = ['phone', 'name', 'customerId', 'number', 'ref', 'recipientName'];
const FORBIDDEN_MORE = ['attentionReason', 'createdBy', 'paidAt', 'rejectReason', 'expireReason'];

const at = (time: string): Date => new Date(`2026-12-08T${time}:00.000Z`);

function lineOf(lineNo: number, expiresAt: Date | null): OrderLineResult {
  return {
    ...{ lineNo, variantId: `variant-${lineNo}`, sku: `SKU-${lineNo}`, units: 1 },
    ...{ priceCents: 28000, status: 'ACTIVE', frozenUntil: null, expiresAt },
    reservationStatus: expiresAt ? 'ACTIVE' : null,
  };
}

function orderOf(
  lines: OrderLineResult[],
  status: OrderResult['status'] = 'RESERVED'
): OrderResult {
  return {
    ...{ id: 'order-1', number: 12, code: 'A-0012', status, source: 'WEB' },
    ...{ deliveryMode: 'PICKUP', ref: 'REF-1', customerId: 'customer-1', createdBy: null },
    ...{ attempt: 1, totalCents: 28000, paymentClaimedAt: at('19:11'), paymentClaimedBy: 'staff' },
    ...{
      paidAt: null,
      rejectReason: null,
      expireReason: null,
      attentionReason: 'PAYMENT_TO_CONFIRM',
    },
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

function whitelistCases(): void {
  it('WC «Allowed keys only»: solo las claves permitidas, también las anidadas', () => {
    const lines = [lineOf(1, at('15:40')), lineOf(2, at('15:42'))];
    const descriptions = new Map([1, 2].map((n) => [`variant-${n}`, descriptionOf(n, true)]));

    const keys = keysOf(toPublicOrder(orderOf(lines), descriptions));

    expect(keys.filter((key) => !ALLOWED_KEYS.has(key))).toEqual([]);
    expect(keys.filter((key) => [...FORBIDDEN, ...FORBIDDEN_MORE].includes(key))).toEqual([]);
    expect(Object.keys(toPublicOrder(orderOf(lines), descriptions)).sort()).toEqual(
      [...ALLOWED_ORDER, 'createdAt', 'lines'].sort()
    );
  });

  it('una línea sin descripción sale con su SKU como nombre', () => {
    const view = toPublicOrder(orderOf([lineOf(1, null)]), new Map());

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

    expect(toPublicOrder(orderOf([lineOf(1, null)]), descriptions).lines[0]?.photo).toBeNull();
  });
}

function expiryCases(): void {
  it('WC «Reserved order with two lines»: el menor vencimiento', () => {
    const lines = [lineOf(1, at('15:42')), lineOf(2, at('15:40'))];

    expect(earliestActiveExpiry(lines)).toEqual(at('15:40'));
    expect(toPublicOrder(orderOf(lines), new Map()).expiresAt).toEqual(at('15:40'));
  });

  it('WC «Paid order»: sin reservas activas expiresAt es null', () => {
    const lines = [{ ...lineOf(1, null), reservationStatus: 'SOLD' as const }];

    expect(earliestActiveExpiry(lines)).toBeNull();
    expect(toPublicOrder(orderOf(lines, 'PAID'), new Map()).expiresAt).toBeNull();
  });
}

describe('Vista pública del pedido', () => {
  whitelistCases();
  photoCases();
  expiryCases();
});

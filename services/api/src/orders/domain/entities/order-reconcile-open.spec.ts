import { at, orderIn, pulled, snap, typesOf } from '../../testing/order-builders.js';
import type { ReservationSnapshot, SnapshotStatus } from '../reservation-snapshot.js';
import type { Order } from './order.entity.js';

const READ_AT = at(300);
const NOW = at(301);
const TIMEOUT = 120;

const reconcile = (order: Order, snapshots: ReservationSnapshot[]) =>
  order.reconcile(snapshots, READ_AT, NOW, TIMEOUT);

const releasedIds = (event: Record<string, unknown>): string[] =>
  (event.release as { reservationId: string }[]).map((ref) => ref.reservationId);

const ended = (status: SnapshotStatus) =>
  status === 'REJECTED'
    ? snap('res-1', 1, status, { rejectReason: 'INSUFFICIENT_STOCK' })
    : snap('res-1', 1, status);

function reservedPaidCases(): void {
  it('OL «Reserved, all lines sold»: PAID y order.paid', () => {
    const order = orderIn('RESERVED', ['ACTIVE', 'ACTIVE']);
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'SOLD')]);

    expect([order.status, order.paidAt, order.statusSince]).toEqual(['PAID', NOW, NOW]);
    expect(typesOf(pulled(order))).toEqual(['order.paid']);
  });

  it('OL «Reserved, reservations alive»: no cambia ni publica', () => {
    const order = orderIn('RESERVED', ['ACTIVE', 'ACTIVE']);
    reconcile(order, [snap('res-1', 1, 'ACTIVE'), snap('res-2', 2, 'FROZEN')]);

    expect([order.status, order.statusSince, pulled(order)]).toEqual(['RESERVED', at(0), []]);
  });
}

function reservedExpiredCases(): void {
  it('OL «Reserved, a reservation expired without payment»: TTL y libera la línea 2', () => {
    const order = orderIn('RESERVED', ['ACTIVE', 'ACTIVE']);
    reconcile(order, [snap('res-1', 1, 'EXPIRED'), snap('res-2', 2, 'ACTIVE')]);

    expect([order.status, order.expireReason, order.statusSince]).toEqual(['EXPIRED', 'TTL', NOW]);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.expired']);
    expect(releasedIds(events[0])).toEqual(['res-2']);
  });

  it.each(['RELEASED', 'REJECTED'] as const)(
    'OL «Reserved, a reservation released or rejected» (%s): EXPIRED con TTL',
    (status) => {
      const order = orderIn('RESERVED', ['ACTIVE']);
      reconcile(order, [ended(status)]);

      expect([order.status, order.expireReason]).toEqual(['EXPIRED', 'TTL']);
    }
  );
}

function reservedWithPaymentCases(): void {
  it('OL «Reserved, a reservation expired with payment»: TTL y EXPIRED_WITH_PAYMENT', () => {
    const options = { paid: true, attentionReason: 'PAYMENT_TO_CONFIRM' as const };
    const order = orderIn('RESERVED', ['ACTIVE'], options);
    reconcile(order, [snap('res-1', 1, 'EXPIRED')]);

    expect([order.status, order.expireReason, order.attentionReason]).toEqual([
      'EXPIRED',
      'TTL',
      'EXPIRED_WITH_PAYMENT',
    ]);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.expired', 'order.attention_required']);
    expect(events[1].reason).toBe('EXPIRED_WITH_PAYMENT');
  });
}

function confirmingPaidCases(): void {
  it('OL «Confirming, all lines sold»: PAID y order.paid', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'SOLD')]);

    expect([order.status, order.paidAt, order.attentionReason]).toEqual(['PAID', NOW, null]);
    expect(typesOf(pulled(order))).toEqual(['order.paid']);
  });

  it('OL «Confirming, sales on their way»: sigue CONFIRMING sin eventos', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'FROZEN')]);

    expect(order.lines[0].status).toBe('SOLD');
    expect([order.status, order.statusSince, pulled(order)]).toEqual(['CONFIRMING', at(0), []]);
  });
}

function confirmingExpiredCases(): void {
  it('OL «Confirming, a reservation expired»: SALE_NOT_APPLIED y la línea 1 SOLD', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'EXPIRED')]);

    expect([order.status, order.expireReason, order.lines[0].status]).toEqual([
      'EXPIRED',
      'SALE_NOT_APPLIED',
      'SOLD',
    ]);
    expect(typesOf(pulled(order))).toEqual(['order.expired', 'order.attention_required']);
  });

  it.each(['RELEASED', 'REJECTED'] as const)(
    'OL «Confirming, a reservation released or rejected» (%s): SALE_NOT_APPLIED',
    (status) => {
      const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });
      reconcile(order, [ended(status)]);

      expect([order.status, order.expireReason]).toEqual(['EXPIRED', 'SALE_NOT_APPLIED']);
    }
  );
}

function confirmingSaleFailedCases(): void {
  it('OL «Confirming, a sale failed»: SALE_NOT_APPLIED y libera esa reserva', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'FROZEN', { saleFailed: true })]);

    expect([order.status, order.expireReason, order.attentionReason]).toEqual([
      'EXPIRED',
      'SALE_NOT_APPLIED',
      'SALE_NOT_APPLIED',
    ]);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.expired', 'order.attention_required']);
    expect(releasedIds(events[0])).toEqual(['res-1']);
  });

  it('OL «A sold line never goes back»: una lectura vieja no la devuelve a ACTIVE', () => {
    const order = orderIn('CONFIRMING', ['SOLD', 'ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'FROZEN'), snap('res-2', 2, 'FROZEN')]);

    expect([order.lines[0].status, order.status, pulled(order)]).toEqual([
      'SOLD',
      'CONFIRMING',
      [],
    ]);
  });
}

describe('Order.reconcile: RESERVED', () => {
  reservedPaidCases();
  reservedExpiredCases();
  reservedWithPaymentCases();
});

describe('Order.reconcile: CONFIRMING', () => {
  confirmingPaidCases();
  confirmingExpiredCases();
  confirmingSaleFailedCases();
});

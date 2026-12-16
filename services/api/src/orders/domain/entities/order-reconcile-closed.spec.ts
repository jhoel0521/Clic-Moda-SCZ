import { at, orderIn, pulled, snap, typesOf } from '../../testing/order-builders.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import type { Order } from './order.entity.js';

const NOW = at(301);
const TIMEOUT = 120;

const reconcile = (order: Order, snapshots: ReservationSnapshot[], now = NOW) =>
  order.reconcile(snapshots, now, now, TIMEOUT);

const releasedIds = (event: Record<string, unknown>): string[] =>
  (event.release as { reservationId: string }[]).map((ref) => ref.reservationId);

const SALE_NOT_APPLIED = {
  paid: true,
  expireReason: 'SALE_NOT_APPLIED' as const,
  attentionReason: 'SALE_NOT_APPLIED' as const,
};

function paidCases(): void {
  it('OL «Paid does not change»: no cambia ni publica', () => {
    const order = orderIn('PAID', ['SOLD'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'SOLD')]);

    expect([order.status, order.statusSince, order.updatedAt]).toEqual(['PAID', at(0), at(0)]);
    expect(pulled(order)).toEqual([]);
  });
}

function closedSaleCases(): void {
  it.each(['CANCELLED', 'REJECTED'] as const)(
    'OL «Sale after a cancelled or rejected order» (%s): SALE_AFTER_CLOSE sin cambiar de estado',
    (status) => {
      const order = orderIn(status, ['ACTIVE']);
      reconcile(order, [snap('res-1', 1, 'SOLD')]);

      expect([order.lines[0].status, order.status, order.statusSince]).toEqual([
        'SOLD',
        status,
        at(0),
      ]);
      expect(order.attentionReason).toBe('SALE_AFTER_CLOSE');
      const events = pulled(order);
      expect(typesOf(events)).toEqual(['order.attention_required']);
      expect(events[0].reason).toBe('SALE_AFTER_CLOSE');
    }
  );
}

function closedOtherCases(): void {
  it('OL «Other changes on a closed order»: CANCELLED con la línea 1 RELEASED', () => {
    const order = orderIn('CANCELLED', ['ACTIVE']);
    reconcile(order, [snap('res-1', 1, 'RELEASED')]);

    expect([order.lines[0].status, order.status, pulled(order)]).toEqual([
      'RELEASED',
      'CANCELLED',
      [],
    ]);
  });

  it('OL «Other changes on a closed order»: REJECTED con la línea 1 EXPIRED', () => {
    const order = orderIn('REJECTED', ['REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'EXPIRED')]);

    expect([order.lines[0].status, order.status, pulled(order)]).toEqual([
      'EXPIRED',
      'REJECTED',
      [],
    ]);
  });
}

function expiredPaidCases(): void {
  it('OL «Expired order with all lines sold»: PAID con paidAt, sin motivos', () => {
    const order = orderIn('EXPIRED', ['SOLD', 'ACTIVE'], SALE_NOT_APPLIED);
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'SOLD')]);

    expect([order.status, order.paidAt, order.statusSince]).toEqual(['PAID', NOW, NOW]);
    expect([order.attentionReason, order.expireReason]).toEqual([null, null]);
    expect(typesOf(pulled(order))).toEqual(['order.paid']);
  });

  it('OL «Expire reason cleared when paid»: sin expireReason al llegar a PAID', () => {
    const order = orderIn('EXPIRED', ['ACTIVE'], SALE_NOT_APPLIED);
    reconcile(order, [snap('res-1', 1, 'SOLD')]);

    expect([order.status, order.expireReason, order.attentionReason]).toEqual(['PAID', null, null]);
  });
}

function expiredSaleCases(): void {
  it('OL «Sale after an expired order»: sigue EXPIRED con SALE_AFTER_CLOSE', () => {
    const order = orderIn('EXPIRED', ['ACTIVE', 'ACTIVE'], SALE_NOT_APPLIED);
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'EXPIRED')]);

    expect([order.lines[0].status, order.status, order.attentionReason]).toEqual([
      'SOLD',
      'EXPIRED',
      'SALE_AFTER_CLOSE',
    ]);
    expect(typesOf(pulled(order))).toEqual(['order.attention_required']);
  });

  it('OL «Expired order without news»: no cambia ni publica', () => {
    const order = orderIn('EXPIRED', ['EXPIRED', 'RELEASED'], { expireReason: 'TTL' });
    reconcile(order, [snap('res-1', 1, 'EXPIRED'), snap('res-2', 2, 'RELEASED')]);

    expect([order.status, order.updatedAt, pulled(order)]).toEqual(['EXPIRED', at(0), []]);
  });
}

function saleAfterFailureCases(): void {
  it('OL «Sale that arrives after the sale failure»: sigue CONFIRMING con SALE_NOT_APPLIED', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
    const failed = snap('res-2', 2, 'FROZEN', { saleFailed: true });
    reconcile(order, [snap('res-1', 1, 'FROZEN'), failed]);
    reconcile(order, [snap('res-1', 1, 'SOLD'), failed], at(302));

    expect([order.status, order.lines[0].status, order.attentionReason]).toEqual([
      'CONFIRMING',
      'SOLD',
      'SALE_NOT_APPLIED',
    ]);
    const attention = pulled(order).filter((event) => event.type === 'order.attention_required');
    expect(attention.map((event) => event.reason)).toEqual(['SALE_NOT_APPLIED']);
  });
}

function staleReadCases(): void {
  it('OL «Expired order keeps its reason and releases» (dominio): TTL y libera la línea 2', () => {
    const order = orderIn('RESERVED', ['ACTIVE', 'ACTIVE']);
    reconcile(order, [snap('res-1', 1, 'EXPIRED'), snap('res-2', 2, 'ACTIVE')]);

    expect(order.expireReason).toBe('TTL');
    expect(releasedIds(pulled(order)[0])).toEqual(['res-2']);
  });

  it('OL «Stale read applied after a newer one»: la lectura vieja no cambia nada', () => {
    const order = orderIn('RESERVED', ['ACTIVE']);
    reconcile(order, [snap('res-1', 1, 'EXPIRED')]);
    reconcile(order, [snap('res-1', 1, 'ACTIVE')], at(302));

    expect([order.status, order.lines[0].status, order.statusSince]).toEqual([
      'EXPIRED',
      'EXPIRED',
      NOW,
    ]);
    expect(typesOf(pulled(order))).toEqual(['order.expired']);
  });
}

function noticeCases(): void {
  it('OL «Repeated notice» (dominio): un solo order.reserved y statusSince de la primera', () => {
    const order = orderIn('RESERVING', ['REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'ACTIVE')]);
    reconcile(order, [snap('res-1', 1, 'ACTIVE')], at(302));

    expect([order.status, order.statusSince]).toEqual(['RESERVED', NOW]);
    expect(typesOf(pulled(order))).toEqual(['order.reserved']);
  });

  it('OL «Notice of a previous attempt» (dominio): la reserva del intento 1 no cambia nada', () => {
    const line = { status: 'ACTIVE' as const, reservationId: 'res-1b' };
    const order = orderIn('RESERVED', [line], {
      ...{ paid: true, attempt: 2, attentionReason: 'PAYMENT_TO_CONFIRM' as const },
    });
    reconcile(order, [snap('res-1', 1, 'EXPIRED'), snap('res-1b', 1, 'ACTIVE')]);

    expect([order.status, order.statusSince, pulled(order)]).toEqual(['RESERVED', at(0), []]);
  });
}

describe('Order.reconcile: PAID, CANCELLED y REJECTED', () => {
  paidCases();
  closedSaleCases();
  closedOtherCases();
});

describe('Order.reconcile: EXPIRED', () => {
  expiredPaidCases();
  expiredSaleCases();
  saleAfterFailureCases();
});

describe('Order.reconcile: lecturas viejas y avisos repetidos', () => {
  staleReadCases();
  noticeCases();
});

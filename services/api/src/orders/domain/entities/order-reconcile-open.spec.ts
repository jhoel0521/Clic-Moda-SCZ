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

const claimedAgo = (seconds: number) => ({
  paid: true,
  paymentClaimedAt: new Date(READ_AT.getTime() - seconds * 1000),
});

function reservedPaymentCases(): void {
  it('OL «Reserved with a payment nobody confirmed»: abre PAYMENT_TO_CONFIRM una sola vez', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], claimedAgo(120));
    reconcile(order, [snap('res-1', 1, 'FROZEN')]);
    reconcile(order, [snap('res-1', 1, 'FROZEN')]);

    expect([order.status, order.attentionReason]).toEqual(['RESERVED', 'PAYMENT_TO_CONFIRM']);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.attention_required']);
    expect(events[0].reason).toBe('PAYMENT_TO_CONFIRM');
  });

  it('OL «Reserved with a payment nobody confirmed»: a 119 s no publica nada', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], claimedAgo(119));
    reconcile(order, [snap('res-1', 1, 'FROZEN')]);

    expect([order.attentionReason, pulled(order)]).toEqual([null, []]);
  });
}

function reservedPaymentRepeatCases(): void {
  it('con un motivo de atención ya abierto no publica nada', () => {
    const options = { ...claimedAgo(300), attentionReason: 'PAYMENT_TO_CONFIRM' as const };
    const order = orderIn('RESERVED', ['ACTIVE'], options);
    reconcile(order, [snap('res-1', 1, 'FROZEN')]);

    expect(pulled(order)).toEqual([]);
  });
}

function confirmingPaidCases(): void {
  it('OL «Confirming, all lines sold»: PAID y order.paid', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'SOLD')]);

    expect([order.status, order.paidAt, order.attentionReason]).toEqual(['PAID', NOW, null]);
    expect(typesOf(pulled(order))).toEqual(['order.paid']);
  });

  it('OL «Confirming, sales on their way»: a 119 s sigue CONFIRMING sin eventos', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
    order.reconcile([snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'FROZEN')], at(119), NOW, TIMEOUT);

    expect(order.lines[0].status).toBe('SOLD');
    expect([order.status, order.statusSince, pulled(order)]).toEqual(['CONFIRMING', at(0), []]);
  });

  it('OL «Reason cleared when a held sale is applied»: PAID sin motivo', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], {
      paid: true,
      attentionReason: 'SALE_NOT_APPLIED',
    });
    reconcile(order, [snap('res-1', 1, 'SOLD')]);

    expect([order.status, order.attentionReason]).toEqual(['PAID', null]);
  });
}

// Un CONFIRMING con el pago anotado no vence: sigue con su caso abierto, sin liberar nada.
function expectHeld(order: Order): void {
  expect([order.status, order.attentionReason, order.expireReason]).toEqual([
    'CONFIRMING',
    'SALE_NOT_APPLIED',
    null,
  ]);
  const events = pulled(order);
  expect(typesOf(events)).toEqual(['order.attention_required']);
  expect(events[0].release).toBeUndefined();
}

function confirmingExpiredCases(): void {
  it('OL «Confirming, a reservation expired»: sigue CONFIRMING y la línea 1 SOLD', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'EXPIRED')]);

    expect(order.lines[0].status).toBe('SOLD');
    expectHeld(order);
  });

  it.each(['RELEASED', 'REJECTED'] as const)(
    'OL «Confirming, a reservation released or rejected» (%s): sigue CONFIRMING',
    (status) => {
      const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });
      reconcile(order, [ended(status)]);

      expectHeld(order);
    }
  );
}

function confirmingSaleFailedCases(): void {
  it('OL «Confirming, a sale failed»: sigue CONFIRMING y no libera la reserva', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });
    order.reconcile([snap('res-1', 1, 'FROZEN', { saleFailed: true })], at(10), at(11), TIMEOUT);

    expectHeld(order);
    expect(order.statusSince).toEqual(at(0));
  });

  it('OL «A sold line never goes back»: una lectura vieja no la devuelve a ACTIVE', () => {
    const order = orderIn('CONFIRMING', ['SOLD', 'ACTIVE'], { paid: true });
    order.reconcile(
      [snap('res-1', 1, 'FROZEN'), snap('res-2', 2, 'FROZEN')],
      at(10),
      at(11),
      TIMEOUT
    );

    expect([order.lines[0].status, order.status, pulled(order)]).toEqual([
      'SOLD',
      'CONFIRMING',
      [],
    ]);
  });
}

function confirmingWaitCases(): void {
  it('OL «Confirming, the sale does not arrive»: a 120 s abre el caso sin mover statusSince', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });
    order.reconcile([snap('res-1', 1, 'FROZEN')], at(120), at(121), TIMEOUT);

    expectHeld(order);
    expect(order.statusSince).toEqual(at(0));
  });

  it('OL «Confirming, the case is opened once»: la segunda lectura no publica ni cambia', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'FROZEN')]);
    pulled(order);
    const before = order.updatedAt;
    reconcile(order, [snap('res-1', 1, 'FROZEN')]);

    expect([pulled(order), order.updatedAt]).toEqual([[], before]);
  });
}

describe('Order.reconcile: RESERVED', () => {
  reservedPaidCases();
  reservedExpiredCases();
  reservedWithPaymentCases();
  reservedPaymentCases();
  reservedPaymentRepeatCases();
});

describe('Order.reconcile: CONFIRMING', () => {
  confirmingPaidCases();
  confirmingExpiredCases();
  confirmingSaleFailedCases();
  confirmingWaitCases();
});

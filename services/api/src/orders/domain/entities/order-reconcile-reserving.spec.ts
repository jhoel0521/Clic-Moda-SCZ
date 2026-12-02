import { at, orderIn, pulled, snap, typesOf, PAYMENT_AT } from '../../testing/order-builders.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import type { OrderRejectReason } from '../value-objects/order-values.js';
import type { Order } from './order.entity.js';

// Lectura a los 30 s del pedido, aplicada al segundo siguiente, con el plazo de 120 s.
const READ_AT = at(30);
const NOW = at(31);
const TIMEOUT = 120;

const reconcile = (order: Order, snapshots: ReservationSnapshot[]) =>
  order.reconcile(snapshots, READ_AT, NOW, TIMEOUT);

const rejected = (id: string, lineNo: number, reason: OrderRejectReason) =>
  snap(id, lineNo, 'REJECTED', { rejectReason: reason });

const lineStates = (order: Order) => order.lines.map((line) => [line.lineNo, line.status]);

function lineRuleCases(): void {
  it('OL «Line without a row does not change»: la línea sin fila sigue REQUESTED', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'ACTIVE')]);

    expect(lineStates(order)).toEqual([
      [1, 'ACTIVE'],
      [2, 'REQUESTED'],
    ]);
    expect([order.statusSince, pulled(order)]).toEqual([at(0), []]);
  });

  it('OL «Row of an unknown line»: la fila de la línea 7 va en ignored', () => {
    const order = orderIn('RESERVING', ['REQUESTED']);
    const unknown = snap('res-7', 7, 'ACTIVE');
    const report = reconcile(order, [snap('res-1', 1, 'ACTIVE'), unknown]);

    expect(report.ignored).toEqual([unknown]);
    expect(lineStates(order)).toEqual([[1, 'ACTIVE']]);
  });
}

function soldCases(): void {
  it('OL «Reserving, all lines sold»: PAID con paidAt, sin motivo y order.paid', () => {
    const order = orderIn('RESERVING', ['ACTIVE', 'REQUESTED'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'SOLD')]);

    expect([order.status, order.paidAt, order.statusSince]).toEqual(['PAID', NOW, NOW]);
    expect([order.attentionReason, order.expireReason]).toEqual([null, null]);
    expect(typesOf(pulled(order))).toEqual(['order.paid']);
  });
}

function rejectedWithoutPaymentCases(): void {
  it('OL «Reserving, a line rejected without payment»: REJECTED y release de la línea 1', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'ACTIVE'), rejected('res-2', 2, 'INSUFFICIENT_STOCK')]);

    expect([order.status, order.rejectReason, order.statusSince]).toEqual([
      'REJECTED',
      'INSUFFICIENT_STOCK',
      NOW,
    ]);
    const [event, ...rest] = pulled(order);
    expect([event.type, event.release, rest]).toEqual([
      'order.rejected',
      [{ reservationId: 'res-1', variantId: 'variant-1', units: 1 }],
      [],
    ]);
  });

  it('OL «Reserving, two lines rejected for different reasons»: el motivo de la línea 1', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcile(order, [
      rejected('res-1', 1, 'PROCESSING_FAILED'),
      rejected('res-2', 2, 'INSUFFICIENT_STOCK'),
    ]);

    expect([order.status, order.rejectReason]).toEqual(['REJECTED', 'PROCESSING_FAILED']);
  });
}

function rejectionOverExpiryCases(): void {
  it('OL «Reserving, a rejection wins over an expiry»: REJECTED y no EXPIRED', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'EXPIRED'), rejected('res-2', 2, 'INSUFFICIENT_STOCK')]);

    expect([order.status, order.rejectReason, order.expireReason]).toEqual([
      'REJECTED',
      'INSUFFICIENT_STOCK',
      null,
    ]);
  });

  it('OL «Multi-variant cart with one sold out»: REJECTED y libera las otras dos', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED', 'REQUESTED']);
    const read = [snap('res-1', 1, 'ACTIVE'), rejected('res-2', 2, 'INSUFFICIENT_STOCK')];
    reconcile(order, [...read, snap('res-3', 3, 'FROZEN')]);

    expect([order.status, order.rejectReason]).toEqual(['REJECTED', 'INSUFFICIENT_STOCK']);
    const release = pulled(order)[0].release as { reservationId: string }[];
    expect(release.map((ref) => ref.reservationId)).toEqual(['res-1', 'res-3']);
  });
}

function rejectedForStockCases(): void {
  it('OL «Reserving, a line rejected for stock with payment»: EXPIRED con LATE_PAYMENT_NO_STOCK', () => {
    const order = orderIn('RESERVING', ['REQUESTED'], { paid: true });
    reconcile(order, [rejected('res-1', 1, 'INSUFFICIENT_STOCK')]);

    expect([order.status, order.expireReason, order.attentionReason]).toEqual([
      'EXPIRED',
      'LATE_PAYMENT_NO_STOCK',
      'LATE_PAYMENT_NO_STOCK',
    ]);
    expect([order.paymentClaimedAt, order.statusSince]).toEqual([PAYMENT_AT, NOW]);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.expired', 'order.attention_required']);
    expect(events.map((event) => event.reason)).toEqual([
      'LATE_PAYMENT_NO_STOCK',
      'LATE_PAYMENT_NO_STOCK',
    ]);
  });
}

function rejectedOtherReasonCases(): void {
  it.each(['PROCESSING_FAILED', 'LINE_ALREADY_HELD'] as const)(
    'OL «Reserving, a line rejected for another reason with payment» (%s): STOCK_PROCESSING_FAILED',
    (reason) => {
      const order = orderIn('RESERVING', ['REQUESTED'], { paid: true });
      reconcile(order, [rejected('res-1', 1, reason)]);

      expect([order.status, order.expireReason]).toEqual(['EXPIRED', 'STOCK_PROCESSING_FAILED']);
      expect(typesOf(pulled(order))).toEqual(['order.expired', 'order.attention_required']);
    }
  );
}

function liveHolderCases(): void {
  it('OL «Reserving, line held by a live reservation of a previous attempt»: libera la del intento 1', () => {
    const line = { status: 'REQUESTED' as const, reservationId: 'res-1b' };
    const order = orderIn('RESERVING', [line], { paid: true, attempt: 2 });
    reconcile(order, [rejected('res-1b', 1, 'LINE_ALREADY_HELD'), snap('res-1', 1, 'ACTIVE')]);

    expect([order.lines[0].status, order.status, order.expireReason]).toEqual([
      'REJECTED',
      'EXPIRED',
      'STOCK_PROCESSING_FAILED',
    ]);
    const [expired] = pulled(order);
    expect(expired.release).toEqual([{ reservationId: 'res-1', variantId: 'variant-1', units: 1 }]);
  });
}

// Intento 2 con pago: la línea 1 ocupada por la reserva vendida del intento 1, la línea 2 ACTIVE.
function soldHolderOrder(): Order {
  const lines = [
    { status: 'REQUESTED' as const, reservationId: 'res-1b' },
    { status: 'REQUESTED' as const, reservationId: 'res-2b' },
  ];
  const order = orderIn('RESERVING', lines, { paid: true, attempt: 2 });
  const read = [rejected('res-1b', 1, 'LINE_ALREADY_HELD'), snap('res-1', 1, 'SOLD')];
  reconcile(order, [...read, snap('res-2b', 2, 'ACTIVE')]);
  return order;
}

function soldHolderCases(): void {
  it('OL «Reserving, line held by a sold reservation of a previous attempt» (dominio): la línea 1 queda SOLD', () => {
    const order = soldHolderOrder();

    expect([order.lines[0].status, order.lines[0].reservationId]).toEqual(['SOLD', 'res-1']);
    expect(order.status).not.toBe('EXPIRED');
    expect(order.expireReason).toBeNull();
  });
}

function updatedAtCases(): void {
  it('updatedAt cambia solo cuando algo cambia', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    const read = [snap('res-1', 1, 'ACTIVE')];
    reconcile(order, read);
    order.reconcile(read, at(40), at(41), TIMEOUT);

    expect(order.updatedAt).toEqual(NOW);
  });
}

describe('Order.reconcile: reglas de líneas', () => {
  lineRuleCases();
});

describe('Order.reconcile: RESERVING, reglas 1 a 3', () => {
  soldCases();
  rejectedWithoutPaymentCases();
  rejectionOverExpiryCases();
  rejectedForStockCases();
  rejectedOtherReasonCases();
  liveHolderCases();
  soldHolderCases();
});

describe('Order.reconcile: updatedAt', () => {
  updatedAtCases();
});

// Lee a los `readSec` segundos del pedido y aplica la lectura a los `nowSec`.
const reconcileAt = (
  order: Order,
  snapshots: ReservationSnapshot[],
  readSec: number,
  nowSec = readSec
) => order.reconcile(snapshots, at(readSec), at(nowSec), TIMEOUT);

const releasedIds = (event: Record<string, unknown>): string[] =>
  (event.release as { reservationId: string }[]).map((ref) => ref.reservationId);

function endedCases(): void {
  it('OL «Reserving, a reservation expired without payment»: EXPIRED con TTL y libera la línea 2', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'EXPIRED')]);

    expect([order.status, order.expireReason, order.statusSince]).toEqual(['EXPIRED', 'TTL', NOW]);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.expired']);
    expect([events[0].reason, releasedIds(events[0])]).toEqual(['TTL', ['res-2']]);
  });

  it('OL «Reserving, a reservation expired with payment»: TTL y EXPIRED_WITH_PAYMENT', () => {
    const order = orderIn('RESERVING', ['REQUESTED'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'EXPIRED')]);

    expect([order.status, order.expireReason, order.attentionReason]).toEqual([
      'EXPIRED',
      'TTL',
      'EXPIRED_WITH_PAYMENT',
    ]);
    expect(typesOf(pulled(order))).toEqual(['order.expired', 'order.attention_required']);
  });

  it('OL «Reserving, a reservation released»: EXPIRED con TTL', () => {
    const order = orderIn('RESERVING', ['REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'RELEASED')]);

    expect([order.status, order.expireReason]).toEqual(['EXPIRED', 'TTL']);
  });
}

function reservedCases(): void {
  it('OL «Reserving, all unsold lines active without payment»: RESERVED sin caso', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'ACTIVE'), snap('res-2', 2, 'FROZEN')]);

    expect(lineStates(order)).toEqual([
      [1, 'ACTIVE'],
      [2, 'ACTIVE'],
    ]);
    expect([order.status, order.statusSince]).toEqual(['RESERVED', NOW]);
    expect(typesOf(pulled(order))).toEqual(['order.reserved']);
  });

  it('OL «Reserving, all unsold lines active with payment»: RESERVED con PAYMENT_TO_CONFIRM', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED'], { paid: true });
    reconcile(order, [snap('res-1', 1, 'ACTIVE'), snap('res-2', 2, 'ACTIVE')]);

    expect([order.status, order.attentionReason]).toEqual(['RESERVED', 'PAYMENT_TO_CONFIRM']);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.reserved', 'order.attention_required']);
    expect(events[1].reason).toBe('PAYMENT_TO_CONFIRM');
  });
}

function pairsReservedCases(): void {
  it('OL «Pairs reserved» (dominio): todas ACTIVE dan RESERVED y order.reserved', () => {
    const order = orderIn('RESERVING', ['REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'ACTIVE')]);

    expect(order.status).toBe('RESERVED');
    expect(typesOf(pulled(order))).toEqual(['order.reserved']);
  });

  it('OL «Reserving, line held by a sold reservation of a previous attempt»: RESERVED con PAYMENT_TO_CONFIRM', () => {
    const order = soldHolderOrder();

    expect([order.status, order.attentionReason, order.expireReason]).toEqual([
      'RESERVED',
      'PAYMENT_TO_CONFIRM',
      null,
    ]);
    const reasons = pulled(order).map((event) => event.reason);
    expect(reasons).not.toContain('LATE_PAYMENT_NO_STOCK');
  });
}

function deadlineCases(): void {
  it('OL «Reserving past its deadline»: a los 120 s, RESERVING_TIMEOUT y libera las dos', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcileAt(order, [snap('res-1', 1, 'ACTIVE')], 120);

    expect([order.status, order.expireReason, order.attentionReason]).toEqual([
      'EXPIRED',
      'RESERVING_TIMEOUT',
      'RESERVING_TIMEOUT',
    ]);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.expired', 'order.attention_required']);
    expect(releasedIds(events[0])).toEqual(['res-1', 'res-2']);
  });

  it('OL «Reserving, nothing decided yet»: a los 119 s no cambia', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcileAt(order, [snap('res-1', 1, 'ACTIVE')], 119);

    expect(lineStates(order)).toEqual([
      [1, 'ACTIVE'],
      [2, 'REQUESTED'],
    ]);
    expect([order.status, order.statusSince, pulled(order)]).toEqual(['RESERVING', at(0), []]);
  });
}

function lateReadCases(): void {
  it('OL «Reserving, all active after the deadline»: la regla 5 va antes que el plazo', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcileAt(order, [snap('res-1', 1, 'ACTIVE'), snap('res-2', 2, 'ACTIVE')], 300);

    expect(order.status).toBe('RESERVED');
  });

  it('OL «Stale read past the reserving deadline»: el plazo se mide con la hora de la lectura', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    reconcileAt(order, [snap('res-1', 1, 'ACTIVE')], 119, 121);

    expect([order.status, order.statusSince, pulled(order)]).toEqual(['RESERVING', at(0), []]);
  });
}

function withoutReadCases(): void {
  it('OL «Read error on an overdue reserving order» (dominio): vence y libera sus vigentes', () => {
    const order = orderIn('RESERVING', ['ACTIVE', 'REQUESTED']);
    order.reconcileWithoutRead(at(120), TIMEOUT);

    expect([order.status, order.expireReason, order.updatedAt]).toEqual([
      'EXPIRED',
      'RESERVING_TIMEOUT',
      at(120),
    ]);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.expired', 'order.attention_required']);
    expect(releasedIds(events[0])).toEqual(['res-1', 'res-2']);
  });

  it('sin lectura y antes del plazo, nada cambia', () => {
    const order = orderIn('RESERVING', ['ACTIVE', 'REQUESTED']);
    order.reconcileWithoutRead(at(119), TIMEOUT);

    expect([order.status, order.updatedAt, pulled(order)]).toEqual(['RESERVING', at(0), []]);
  });
}

describe('Order.reconcile: RESERVING, reglas 4 a 6', () => {
  endedCases();
  reservedCases();
  pairsReservedCases();
  deadlineCases();
  lateReadCases();
});

describe('Order.reconcileWithoutRead', () => {
  withoutReadCases();
});

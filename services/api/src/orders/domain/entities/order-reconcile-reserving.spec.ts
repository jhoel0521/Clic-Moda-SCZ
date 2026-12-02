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

import {
  at,
  orderIn,
  pulled,
  snap,
  typesOf,
  BASE_TIME,
  CUSTOMER_ID,
  ORDER_ID,
  PAYMENT_AT,
  refundOf,
  STAFF_ID,
} from '../../testing/order-builders.js';
import { OrderLinkCode } from '../value-objects/order-link-code.vo.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import { Order } from './order.entity.js';
import type { OrderRefund } from './order-refund.js';

const BY = '44444444-4444-4444-8444-444444444444';
const NOW = at(300);
const TIMEOUT = 120;
const newIds = (lineNo: number): string => `new-${lineNo}`;
const CONFLICT_STEP = { kind: 'CONFLICT' };

const reconcile = (order: Order, snapshots: ReservationSnapshot[], now = NOW) =>
  order.reconcile(snapshots, now, now, TIMEOUT);

const confirm = (order: Order, snapshots: ReservationSnapshot[] = [], now = NOW) =>
  order.confirmPayment(BY, snapshots, now, newIds);

const complete = (order: Order, frozen: boolean, ids: string[], now = NOW) =>
  order.completeConfirmation(frozen, ids, BY, [], now, newIds);

const ids = (event: Record<string, unknown>, key: 'lines' | 'release'): string[] =>
  (event[key] as { reservationId: string }[]).map((ref) => ref.reservationId);

function settledCases(): void {
  it.each(['PAID', 'CONFIRMING'] as const)('en %s devuelve DONE sin anotar el pago', (status) => {
    const order = orderIn(status, ['ACTIVE']);

    expect(confirm(order)).toEqual({ kind: 'DONE' });
    expect([order.paymentClaimedAt, order.status, pulled(order)]).toEqual([null, status, []]);
  });
}

function closedCases(): void {
  it.each(['CANCELLED', 'REJECTED'] as const)(
    'OL «Confirm a closed order» (%s): CONFLICT con el pago anotado y PAYMENT_ON_CLOSED_ORDER',
    (status) => {
      const order = orderIn(status, ['RELEASED']);

      expect(confirm(order)).toEqual({ kind: 'CONFLICT' });
      expect([order.status, order.paymentClaimedBy, order.paymentClaimedAt]).toEqual([
        status,
        BY,
        NOW,
      ]);
      expect(order.attentionReason).toBe('PAYMENT_ON_CLOSED_ORDER');
      const events = pulled(order);
      expect([typesOf(events), events[0].reason]).toEqual([
        ['order.attention_required'],
        'PAYMENT_ON_CLOSED_ORDER',
      ]);
      expect(order.refunds).toEqual([unusedDue()]);
    }
  );
}

// La `UNUSED` que abre confirmar el pago de un pedido cerrado: por devolver, Bs 100,00, de quien confirma.
function unusedDue(): unknown {
  return expect.objectContaining({
    kind: 'UNUSED',
    status: 'DUE',
    amountCents: 10000,
    openedBy: BY,
  });
}

// Un pedido cerrado de Bs 280,00 con el pago ya anotado y su `UNUSED` en el estado dado.
function closedWith(status: 'CANCELLED' | 'REJECTED', unused: Partial<OrderRefund>): Order {
  return orderIn(status, [{ status: 'RELEASED', priceCents: 28000 }], {
    paid: true,
    refunds: [refundOf({ kind: 'UNUSED', amountCents: 28000, note: null, ...unused })],
  });
}

const DONE_UNUSED: Partial<OrderRefund> = {
  ...{
    status: 'DONE' as const,
    returnedCents: 28000,
    method: 'QR' as const,
    doneAt: at(100),
    doneBy: STAFF_ID,
  },
  lastKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

function closedRefundCases(): void {
  it('OR «Payment of a rejected order»: dos confirmaciones, las dos CONFLICT y una sola UNUSED DUE', () => {
    const order = orderIn('REJECTED', [{ status: 'REJECTED', priceCents: 28000 }]);

    expect([confirm(order), confirm(order, [], at(400))]).toEqual([CONFLICT_STEP, CONFLICT_STEP]);
    expect(
      order.refunds.map(({ kind, status, amountCents }) => [kind, status, amountCents])
    ).toEqual([['UNUSED', 'DUE', 28000]]);
    expect(typesOf(pulled(order))).toEqual(['order.attention_required']);
  });

  it('OR «Payment confirmed again after the refund»: con la UNUSED DONE, sin otra ni motivo', () => {
    const order = closedWith('CANCELLED', DONE_UNUSED);

    expect(confirm(order)).toEqual(CONFLICT_STEP);
    expect(order.refunds.map((refund) => refund.status)).toEqual(['DONE']);
    expect([order.attentionReason, pulled(order)]).toEqual([null, []]);
  });
}

function closedVoidCases(): void {
  it('OR «Payment confirmed after the refund was removed»: con la UNUSED VOID abre el caso, sin otra', () => {
    const gone = {
      status: 'VOID' as const,
      voidNote: 'No pagó',
      voidedAt: at(100),
      voidedBy: STAFF_ID,
    };
    const order = closedWith('CANCELLED', gone);

    expect(confirm(order)).toEqual(CONFLICT_STEP);
    expect(order.refunds.map((refund) => refund.status)).toEqual(['VOID']);
    expect(order.attentionReason).toBe('PAYMENT_ON_CLOSED_ORDER');
    expect(typesOf(pulled(order))).toEqual(['order.attention_required']);
  });

  it('OL «Confirm a closed order whose refund is registered»: CONFLICT, sin motivo ni aviso', () => {
    const order = closedWith('CANCELLED', DONE_UNUSED);

    expect(confirm(order)).toEqual(CONFLICT_STEP);
    expect([order.attentionReason, typesOf(pulled(order))]).toEqual([null, []]);
  });
}

function closedDueCases(): void {
  it('con la UNUSED DUE tampoco abre otra ni toca el caso que tiene', () => {
    const order = closedWith('REJECTED', {});
    const withCase = Order.restore({ ...order.snapshot(), attentionReason: 'SALE_AFTER_CLOSE' });

    expect(confirm(withCase)).toEqual(CONFLICT_STEP);
    expect([withCase.refunds.length, withCase.attentionReason]).toEqual([1, 'SALE_AFTER_CLOSE']);
  });
}

function reservingCases(): void {
  it('OL «Confirm while still reserving»: anota el pago y al apartarse queda PAYMENT_TO_CONFIRM', () => {
    const order = orderIn('RESERVING', ['REQUESTED']);

    expect(confirm(order)).toEqual({ kind: 'DONE' });
    expect([order.status, order.paymentClaimedBy]).toEqual(['RESERVING', BY]);
    reconcile(order, [snap('res-1', 1, 'ACTIVE')], at(301));
    expect([order.status, order.attentionReason]).toEqual(['RESERVED', 'PAYMENT_TO_CONFIRM']);
  });
}

function reservedCases(): void {
  it('OL «Reason cleared by a confirmation»: CONFIRMING sin motivo y con el primer pago', () => {
    const options = { paid: true, attentionReason: 'PAYMENT_TO_CONFIRM' as const };
    const order = orderIn('RESERVED', ['ACTIVE', 'SOLD'], options);

    expect(confirm(order)).toEqual({ kind: 'FREEZE', reservationIds: ['res-1'] });
    expect(complete(order, true, ['res-1'])).toEqual({ kind: 'DONE' });
    expect([order.status, order.attentionReason, order.paymentClaimedAt]).toEqual([
      'CONFIRMING',
      null,
      PAYMENT_AT,
    ]);
  });

  it('OL «Other reservations after freezing» (dominio): DONE sin order.payment_confirmed', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { paid: true });

    expect(complete(order, true, ['res-other'])).toEqual({ kind: 'DONE' });
    expect([order.status, pulled(order)]).toEqual(['RESERVED', []]);
  });
}

function failedFreezeCases(): void {
  it('congelamiento fallido con las mismas reservas: pago tardío', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { paid: true });

    expect(complete(order, false, ['res-1'])).toEqual({ kind: 'DONE' });
    expect([order.status, order.attempt, order.lines[0].reservationId]).toEqual([
      'RESERVING',
      2,
      'new-1',
    ]);
    expect(typesOf(pulled(order))).toEqual(['order.placed']);
  });

  it('congelamiento fallido con otras reservas vigentes: DONE sin cambiar', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { paid: true });

    expect(complete(order, false, ['res-other'])).toEqual({ kind: 'DONE' });
    expect([order.status, order.attempt, pulled(order)]).toEqual(['RESERVED', 1, []]);
  });

  it('OL «Freezing fails because another confirmation finished» (dominio): sin intento nuevo', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });

    expect(complete(order, false, ['res-1'])).toEqual({ kind: 'DONE' });
    expect([order.status, order.attempt, pulled(order)]).toEqual(['CONFIRMING', 1, []]);
  });
}

function expiredCases(): void {
  it('OL «Reason cleared by a new attempt» (dominio): RESERVING sin motivos', () => {
    const options = {
      expireReason: 'SALE_NOT_APPLIED' as const,
      attentionReason: 'SALE_NOT_APPLIED' as const,
    };
    const order = orderIn('EXPIRED', ['EXPIRED'], { paid: true, ...options });

    expect(confirm(order, [snap('res-1', 1, 'EXPIRED')])).toEqual({ kind: 'DONE' });
    expect([order.status, order.attentionReason, order.expireReason]).toEqual([
      'RESERVING',
      null,
      null,
    ]);
    expect([order.attempt, order.statusSince]).toEqual([2, NOW]);
  });
}

function releaseCases(): void {
  it('OL «Release of a new attempt» (dominio): lines solo la línea 2 y release solo la ACTIVE anterior', () => {
    const order = orderIn('EXPIRED', ['SOLD', 'EXPIRED'], { paid: true });
    const read = [
      snap('res-1', 1, 'SOLD'),
      snap('res-2', 2, 'EXPIRED'),
      snap('res-2a', 2, 'ACTIVE'),
    ];
    confirm(order, read);

    const [placed] = pulled(order);
    expect([placed.type, ids(placed, 'lines'), ids(placed, 'release')]).toEqual([
      'order.placed',
      ['new-2'],
      ['res-2a'],
    ]);
  });
}

function startAttemptCases(): void {
  it('startAttempt usa los ids que da newReservationIds', () => {
    const order = orderIn('RESERVED', ['ACTIVE', 'ACTIVE'], { paid: true });
    order.startAttempt([], NOW, (lineNo) => `fixed-${lineNo}`);

    expect(order.lines.map((line) => [line.reservationId, line.status])).toEqual([
      ['fixed-1', 'REQUESTED'],
      ['fixed-2', 'REQUESTED'],
    ]);
    const [placed] = pulled(order);
    expect([ids(placed, 'lines'), ids(placed, 'release')]).toEqual([
      ['fixed-1', 'fixed-2'],
      ['res-1', 'res-2'],
    ]);
  });
}

// Pedido de 2 líneas CONFIRMING cuya línea 1 se vendió y la venta de la línea 2 falló: sigue CONFIRMING.
function partiallySold(): Order {
  const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
  reconcile(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'FROZEN', { saleFailed: true })]);
  return order;
}

function partialSaleCases(): void {
  it('OL «Partial sale then late payment» (dominio): confirmar otra vez devuelve DONE sin intento nuevo', () => {
    const order = partiallySold();
    const read = [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'FROZEN', { saleFailed: true })];

    expect(confirm(order, read, at(310))).toEqual({ kind: 'DONE' });
    expect([order.status, order.attentionReason, order.attempt]).toEqual([
      'CONFIRMING',
      'SALE_NOT_APPLIED',
      1,
    ]);
    const events = pulled(order);
    expect(events.map((event) => event.type)).toEqual(['order.attention_required']);
    expect(events.some((event) => 'release' in event)).toBe(false);
  });
}

// Un pedido de 2 líneas recién creado con `Order.place`.
function placed(): Order {
  const line = (lineNo: number) => ({
    lineNo,
    variantId: `variant-${lineNo}`,
    sku: `SKU-${lineNo}`,
    units: lineNo,
    priceCents: 10000,
    reservationId: `res-${lineNo}`,
  });
  const base = { id: ORDER_ID, customerId: CUSTOMER_ID, source: 'STAFF' as const, ref: null };
  const context = { deliveryMode: 'PICKUP' as const, recipientName: null, cartCode: null };
  const linkCode = OrderLinkCode.generate();
  return Order.place(
    { ...base, ...context, linkCode, createdBy: STAFF_ID, lines: [line(1), line(2)] },
    BASE_TIME
  );
}

function shapeCases(): void {
  it('OL «Shape of order.placed and order.payment_confirmed» (dominio)', () => {
    const order = placed();
    reconcile(order, [snap('res-1', 1, 'ACTIVE'), snap('res-2', 2, 'ACTIVE')], at(1));
    confirm(order, [], at(2));
    complete(order, true, ['res-1', 'res-2'], at(2));
    order.assignNumber(7);

    const events = pulled(order);
    const refs = [
      { reservationId: 'res-1', lineNo: 1, variantId: 'variant-1', units: 1 },
      { reservationId: 'res-2', lineNo: 2, variantId: 'variant-2', units: 2 },
    ];
    expect([events[0].lines, events[0].release]).toEqual([refs, []]);
    const confirmed = events.find((event) => event.type === 'order.payment_confirmed');
    expect([confirmed?.lines, confirmed?.confirmedBy]).toEqual([refs, BY]);
  });
}

function statusSinceCases(): void {
  it('OL «Each change sets statusSince»: cada cambio fija su hora', () => {
    const order = orderIn('RESERVING', ['REQUESTED']);
    reconcile(order, [snap('res-1', 1, 'ACTIVE')], at(1));
    expect([order.status, order.statusSince]).toEqual(['RESERVED', at(1)]);

    confirm(order, [snap('res-1', 1, 'ACTIVE')], at(300));
    complete(order, true, ['res-1'], at(300));
    expect([order.status, order.statusSince]).toEqual(['CONFIRMING', at(300)]);

    reconcile(order, [snap('res-1', 1, 'SOLD')], at(302));
    expect([order.status, order.statusSince]).toEqual(['PAID', at(302)]);
  });
}

function updatedAtCases(): void {
  it('los métodos de pago mueven updatedAt solo si cambian algo', () => {
    const order = orderIn('RESERVING', ['REQUESTED']);
    order.claimPayment(BY, at(10));
    order.claimPayment(STAFF_ID, at(20));
    expect([order.updatedAt, order.paymentClaimedAt, order.paymentClaimedBy]).toEqual([
      at(10),
      at(10),
      BY,
    ]);

    const paid = orderIn('PAID', ['SOLD'], { paid: true });
    confirm(paid, [], at(30));
    expect(paid.updatedAt).toEqual(at(0));
  });
}

describe('Order.confirmPayment: filas de «Confirmar pago»', () => {
  settledCases();
  closedCases();
  closedRefundCases();
  closedVoidCases();
  closedDueCases();
  reservingCases();
  reservedCases();
  expiredCases();
  releaseCases();
});

describe('Order.completeConfirmation', () => {
  failedFreezeCases();
});

describe('Order.startAttempt', () => {
  startAttemptCases();
  partialSaleCases();
});

describe('Order: forma de los eventos, statusSince y updatedAt', () => {
  shapeCases();
  statusSinceCases();
  updatedAtCases();
});

function expectedStatusCases(): void {
  it('OL «Expected status matches»: con RESERVED esperado y RESERVED sigue como siempre', () => {
    const order = orderIn('RESERVED', ['ACTIVE']);

    const step = order.confirmPayment(BY, [], NOW, newIds, 'RESERVED');

    expect(step).toEqual({ kind: 'FREEZE', reservationIds: [expect.any(String)] });
    expect([order.paymentClaimedBy, order.paymentClaimedAt]).toEqual([BY, NOW]);
  });

  it.each(['EXPIRED', 'CANCELLED', 'CONFIRMING', 'PAID'] as const)(
    'OL «Expected status no longer holds» (%s): STATUS_CHANGED sin pago anotado ni caso abierto',
    (status) => {
      const order = orderIn(status, ['ACTIVE']);

      const step = order.confirmPayment(BY, [], NOW, newIds, 'RESERVED');

      expect(step).toEqual({ kind: 'STATUS_CHANGED', status });
      expect([order.paymentClaimedBy, order.attentionReason, pulled(order)]).toEqual([
        null,
        null,
        [],
      ]);
    }
  );
}

describe('Order.confirmPayment con estado esperado', () => {
  expectedStatusCases();
});

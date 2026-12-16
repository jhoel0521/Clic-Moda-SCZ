import { at, orderIn, pulled, snap, typesOf } from '../../testing/order-builders.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import type { Order } from './order.entity.js';

const NOW = at(300);
const TIMEOUT = 120;

// Como el caso de uso: concilia con la lectura y después cancela.
const cancel = (
  order: Order,
  snapshots: ReservationSnapshot[] = [],
  now = NOW,
  salesBlocked = false
) => {
  order.reconcile(snapshots, now, now, TIMEOUT);
  return order.cancel(snapshots, now, salesBlocked);
};

const releasedIds = (event: Record<string, unknown>): string[] =>
  (event.release as { reservationId: string }[]).map((ref) => ref.reservationId);

function twiceCases(): void {
  it('OL «Cancel twice»: la segunda vez DONE sin cambios', () => {
    const order = orderIn('RESERVED', ['ACTIVE']);
    expect(cancel(order, [snap('res-1', 1, 'ACTIVE')])).toBe('DONE');
    pulled(order);

    expect(cancel(order, [snap('res-1', 1, 'RELEASED')], at(400))).toBe('DONE');
    expect([order.status, order.statusSince, pulled(order)]).toEqual(['CANCELLED', NOW, []]);
  });

  it('cancelar mueve updatedAt solo si cambia algo', () => {
    const order = orderIn('RESERVED', ['ACTIVE']);
    order.cancel([snap('res-1', 1, 'ACTIVE')], NOW);
    order.cancel([snap('res-1', 1, 'ACTIVE')], at(400));

    expect(order.updatedAt).toEqual(NOW);
  });
}

function conflictCases(): void {
  it('OL «Cancel a paid order»: CONFLICT y nada cambia', () => {
    const order = orderIn('PAID', ['SOLD'], { paid: true });

    expect(cancel(order, [snap('res-1', 1, 'SOLD')])).toBe('CONFLICT');
    expect([order.status, order.updatedAt, pulled(order)]).toEqual(['PAID', at(0), []]);
  });

  it.each([false, true])(
    'OL «Cancel a confirming order»: CONFLICT a los 10 s con las ventas bloqueadas = %s',
    (blocked) => {
      const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });

      expect(cancel(order, [snap('res-1', 1, 'FROZEN')], at(10), blocked)).toBe('CONFLICT');
      expect([order.status, order.updatedAt, pulled(order)]).toEqual(['CONFIRMING', at(0), []]);
    }
  );

  it('OL «Cancel a rejected order»: CONFLICT y nada cambia', () => {
    const order = orderIn('REJECTED', [{ status: 'REJECTED', rejectReason: 'INSUFFICIENT_STOCK' }]);

    expect(order.cancel([], NOW)).toBe('CONFLICT');
    expect([order.status, pulled(order)]).toEqual(['REJECTED', []]);
  });
}

function paymentCases(): void {
  it('OL «Cancel an order with a sold line»: CANCELLED_WITH_PAYMENT y no libera la vendida', () => {
    const order = orderIn('EXPIRED', ['SOLD', 'EXPIRED'], {
      paid: true,
      expireReason: 'SALE_NOT_APPLIED',
    });

    expect(cancel(order, [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'EXPIRED')])).toBe('DONE');
    expect([order.status, order.attentionReason]).toEqual(['CANCELLED', 'CANCELLED_WITH_PAYMENT']);
    const events = pulled(order);
    expect(typesOf(events)).toEqual(['order.cancelled', 'order.attention_required']);
    expect(releasedIds(events[0])).toEqual([]);
  });

  it('OL «Cancel an order with a claimed payment»: CANCELLED_WITH_PAYMENT', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { paid: true });
    cancel(order, [snap('res-1', 1, 'ACTIVE')]);

    expect([order.status, order.attentionReason]).toEqual(['CANCELLED', 'CANCELLED_WITH_PAYMENT']);
    expect(typesOf(pulled(order))).toEqual([
      ...['order.attention_required', 'order.cancelled', 'order.attention_required'],
    ]);
  });
}

function reasonCases(): void {
  it('OL «Cancel without a claimed payment clears the reason»: conserva RESERVING_TIMEOUT', () => {
    const reasons = {
      expireReason: 'RESERVING_TIMEOUT' as const,
      attentionReason: 'RESERVING_TIMEOUT' as const,
    };
    const order = orderIn('EXPIRED', ['REQUESTED'], reasons);
    cancel(order);

    expect([order.status, order.attentionReason, order.expireReason]).toEqual([
      'CANCELLED',
      null,
      'RESERVING_TIMEOUT',
    ]);
  });
}

function claimedReasonCases(): void {
  it('OL «Cancel with a claimed payment changes the reason»: conserva LATE_PAYMENT_NO_STOCK', () => {
    const reasons = {
      expireReason: 'LATE_PAYMENT_NO_STOCK' as const,
      attentionReason: 'LATE_PAYMENT_NO_STOCK' as const,
    };
    const order = orderIn('EXPIRED', ['REJECTED'], { paid: true, ...reasons });
    cancel(order, [snap('res-1', 1, 'REJECTED', { rejectReason: 'INSUFFICIENT_STOCK' })]);

    expect([order.attentionReason, order.expireReason]).toEqual([
      'CANCELLED_WITH_PAYMENT',
      'LATE_PAYMENT_NO_STOCK',
    ]);
  });
}

function releaseCases(): void {
  it('OL «Cancel releases the attempt»: lleva la ACTIVE y la que no tiene fila', () => {
    const order = orderIn('RESERVING', ['REQUESTED', 'REQUESTED']);
    cancel(order, [snap('res-1', 1, 'ACTIVE')], at(30));

    const [cancelled] = pulled(order);
    expect([cancelled.type, releasedIds(cancelled)]).toEqual([
      'order.cancelled',
      ['res-1', 'res-2'],
    ]);
  });
}

function reconcileFirstCases(): void {
  it('OL «Cancel reconciles first» (dominio): pasa por EXPIRED con TTL y lo conserva', () => {
    const order = orderIn('RESERVED', ['ACTIVE']);

    expect(cancel(order, [snap('res-1', 1, 'EXPIRED')])).toBe('DONE');
    expect([order.status, order.expireReason]).toEqual(['CANCELLED', 'TTL']);
    expect(typesOf(pulled(order))).toEqual(['order.expired', 'order.cancelled']);
  });

  it('OL «Cancel an order that reconciles to paid» (dominio): CONFLICT y queda PAID', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE'], { paid: true });

    expect(cancel(order, [snap('res-1', 1, 'SOLD')])).toBe('CONFLICT');
    expect(order.status).toBe('PAID');
    expect(typesOf(pulled(order))).toEqual(['order.paid']);
  });
}

const FAILED_SALE = [snap('res-1', 1, 'SOLD'), snap('res-2', 2, 'FROZEN', { saleFailed: true })];

function heldCases(): void {
  it('OL «Cancel a confirming order whose sale was not applied»: libera solo la línea 2', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });

    expect(cancel(order, FAILED_SALE, NOW, true)).toBe('DONE');
    expect([order.status, order.attentionReason]).toEqual(['CANCELLED', 'CANCELLED_WITH_PAYMENT']);
    const events = pulled(order);
    expect(typesOf(events)).toEqual([
      'order.attention_required',
      'order.cancelled',
      'order.attention_required',
    ]);
    expect(releasedIds(events[1])).toEqual(['res-2']);
  });

  it('OL «Cancel a confirming order without blocking its sales»: CONFLICT y sigue con su caso', () => {
    const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });

    expect(cancel(order, FAILED_SALE)).toBe('CONFLICT');
    expect([order.status, order.attentionReason]).toEqual(['CONFIRMING', 'SALE_NOT_APPLIED']);
    expect(typesOf(pulled(order))).toEqual(['order.attention_required']);
  });
}

describe('Order.cancel', () => {
  twiceCases();
  conflictCases();
  paymentCases();
  reasonCases();
  claimedReasonCases();
  releaseCases();
  reconcileFirstCases();
  heldCases();
});

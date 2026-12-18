import type { OrderRefund } from '../../domain/entities/order-refund.js';
import { at, orderIn, refundOf, STAFF_ID } from '../../testing/order-builders.js';
import { visibleState } from './visible-state.js';

describe('visibleState', () => {
  it('une estado, paso de entrega y modalidad', () => {
    const order = orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP' });

    expect(visibleState(order)).toBe('PAID:PENDING:PICKUP');
  });

  it('une también el paso «salió», el cierre y la terminal', () => {
    const sent = orderIn('PAID', ['SOLD'], { deliveryMode: 'TERMINAL', deliveryStatus: 'SENT' });
    const closed = orderIn('PAID', ['SOLD'], {
      deliveryMode: 'PICKUP',
      deliveryStatus: 'RETURNED',
    });

    expect([visibleState(sent), visibleState(closed)]).toEqual([
      ...['PAID:SENT:TERMINAL', 'PAID:RETURNED:PICKUP'],
    ]);
  });
});

describe('visibleState: lo que no cambia', () => {
  it('no cambia con lo que la página no muestra', () => {
    const base = orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP' });
    const later = orderIn('PAID', ['SOLD'], {
      deliveryMode: 'PICKUP',
      updatedAt: new Date('2027-01-01T00:00:00Z'),
      attempt: 2,
      recipientName: 'Otra',
      ...{ warehouseNote: 'Llamar antes', tracking: null, deliveryCity: null },
    });

    expect(visibleState(later)).toBe(visibleState(base));
  });
});

describe('visibleState: lo que cambia', () => {
  it.each([
    ['el estado', () => orderIn('RESERVED', ['ACTIVE'], { deliveryMode: 'PICKUP' })],
    [
      'el paso',
      () => orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP', deliveryStatus: 'PREPARED' }),
    ],
    ['la modalidad', () => orderIn('PAID', ['SOLD'], { deliveryMode: 'DELIVERY' })],
    [
      'el paso «salió»',
      () => orderIn('PAID', ['SOLD'], { deliveryMode: 'DELIVERY', deliveryStatus: 'SENT' }),
    ],
    [
      'el cierre con devolución',
      () => orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP', deliveryStatus: 'RETURNED' }),
    ],
    ['la modalidad terminal', () => orderIn('PAID', ['SOLD'], { deliveryMode: 'TERMINAL' })],
  ])('cambia cuando cambia %s', (_name, other) => {
    const base = orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP' });

    expect(visibleState(other())).not.toBe(visibleState(base));
  });
});

// Un pedido pagado de recojo con esas devoluciones.
const withRefunds = (...refunds: OrderRefund[]) =>
  orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP', refunds });

const KEY = '55555555-5555-4555-8555-555555555555';
const DONE = { status: 'DONE' as const, returnedCents: 10000, method: 'QR' as const };
const VOID = { status: 'VOID' as const, voidNote: 'Pago de otro pedido', voidedAt: at(60) };

describe('visibleState: las devoluciones', () => {
  it('suma el número y el estado de cada devolución viva', () => {
    const order = withRefunds(refundOf(), refundOf({ no: 2, ...DONE, doneAt: at(60) }));

    expect(visibleState(order)).toBe('PAID:PENDING:PICKUP:1=DUE:2=DONE');
  });

  it('cambia al abrir una devolución', () => {
    expect(visibleState(withRefunds(refundOf()))).not.toBe(visibleState(withRefunds()));
  });

  it('cambia al registrarla', () => {
    const done = refundOf({ ...DONE, doneAt: at(60), doneBy: STAFF_ID, lastKey: KEY });

    expect(visibleState(withRefunds(done))).not.toBe(visibleState(withRefunds(refundOf())));
  });

  it('cambia al quitarla, y una quitada es como ninguna', () => {
    const voided = refundOf({ ...VOID, voidedBy: STAFF_ID, lastKey: KEY });

    expect(visibleState(withRefunds(voided))).not.toBe(visibleState(withRefunds(refundOf())));
    expect(visibleState(withRefunds(voided))).toBe(visibleState(withRefunds()));
  });

  it('no cambia con la nota ni con la persona', () => {
    const first = refundOf({ note: 'Pagó dos veces', openedBy: STAFF_ID });
    const second = refundOf({ note: 'Otra nota', openedBy: null });

    expect(visibleState(withRefunds(second))).toBe(visibleState(withRefunds(first)));
  });
});

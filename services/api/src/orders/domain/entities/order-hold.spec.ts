import { at, orderIn, snap, type OrderOptions } from '../../testing/order-builders.js';
import type { ReservationSnapshot } from '../reservation-snapshot.js';
import type { OrderStatus } from '../value-objects/order-values.js';
import { reservationsToHold, reservationsToRelease, salesToBlock } from './order-hold.js';

const props = (status: OrderStatus, lines: ('ACTIVE' | 'SOLD')[], options?: OrderOptions) =>
  orderIn(status, lines, options).snapshot();

const refs = (list: { reservationId: string }[]): string[] => list.map((ref) => ref.reservationId);

type Status = ReservationSnapshot['status'];

const both = (a: Status, b: Status) => [snap('res-1', 1, a), snap('res-2', 2, b)];

function holdCases(): void {
  it('un RESERVED con pago y reservas ACTIVE devuelve las dos ids', () => {
    const order = props('RESERVED', ['ACTIVE', 'ACTIVE'], { paid: true });

    expect(reservationsToHold(order, both('ACTIVE', 'ACTIVE'))).toEqual(['res-1', 'res-2']);
  });

  it('con la línea 1 SOLD y la 2 FROZEN devuelve []; con la 2 ACTIVE, solo la 2', () => {
    const order = props('RESERVED', ['SOLD', 'ACTIVE'], { paid: true });

    expect(reservationsToHold(order, both('SOLD', 'FROZEN'))).toEqual([]);
    expect(reservationsToHold(order, both('SOLD', 'ACTIVE'))).toEqual(['res-2']);
  });
}

function holdNothingCases(): void {
  it('sin pago, con las reservas ya FROZEN o en CONFIRMING devuelve []', () => {
    const unpaid = props('RESERVED', ['ACTIVE'], {});
    const paid = props('RESERVED', ['ACTIVE', 'ACTIVE'], { paid: true });
    const confirming = props('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });

    expect(reservationsToHold(unpaid, [snap('res-1', 1, 'ACTIVE')])).toEqual([]);
    expect(reservationsToHold(paid, both('FROZEN', 'FROZEN'))).toEqual([]);
    expect(reservationsToHold(confirming, both('ACTIVE', 'ACTIVE'))).toEqual([]);
  });
}

function blockCases(): void {
  it('salesToBlock de un pedido de 2 líneas con la línea 1 SOLD trae solo la 2', () => {
    const order = props('CONFIRMING', ['SOLD', 'ACTIVE'], { paid: true });

    expect(salesToBlock(order)).toEqual([
      { reservationId: 'res-2', variantId: 'variant-2', units: 1 },
    ]);
  });
}

// Un pedido cerrado `seconds` antes de la lectura, con su reserva en `status`.
function closed(state: OrderStatus, seconds: number, status: ReservationSnapshot['status']) {
  const order = props(state, ['ACTIVE'], { statusSince: at(300 - seconds) });
  return reservationsToRelease(order, [snap('res-1', 1, status)], at(300), 120);
}

function releaseCases(): void {
  it('un CANCELLED hace 120 s con la reserva FROZEN devuelve su referencia', () => {
    expect(refs(closed('CANCELLED', 120, 'FROZEN'))).toEqual(['res-1']);
  });

  it('OL «A just closed order is left alone»: a 119 s devuelve []', () => {
    expect(closed('CANCELLED', 119, 'FROZEN')).toEqual([]);
  });

  it.each(['RELEASED', 'SOLD'] as const)('con la reserva %s devuelve []', (status) => {
    expect(closed('CANCELLED', 600, status)).toEqual([]);
  });

  it.each(['EXPIRED', 'REJECTED'] as const)('un %s con una ACTIVE devuelve su referencia', (s) => {
    expect(refs(closed(s, 600, 'ACTIVE'))).toEqual(['res-1']);
  });

  it('un CONFIRMING devuelve []', () => {
    expect(closed('CONFIRMING', 600, 'FROZEN')).toEqual([]);
  });
}

describe('order-hold', () => {
  holdCases();
  holdNothingCases();
  blockCases();
  releaseCases();
});

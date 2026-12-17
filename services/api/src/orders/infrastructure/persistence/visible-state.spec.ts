import { orderIn } from '../../testing/order-builders.js';
import { visibleState } from './visible-state.js';

describe('visibleState', () => {
  it('une estado, paso de entrega y modalidad', () => {
    const order = orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP' });

    expect(visibleState(order)).toBe('PAID:PENDING:PICKUP');
  });

  it('no cambia con lo que la página no muestra', () => {
    const base = orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP' });
    const later = orderIn('PAID', ['SOLD'], {
      deliveryMode: 'PICKUP',
      updatedAt: new Date('2027-01-01T00:00:00Z'),
      attempt: 2,
      recipientName: 'Otra',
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
  ])('cambia cuando cambia %s', (_name, other) => {
    const base = orderIn('PAID', ['SOLD'], { deliveryMode: 'PICKUP' });

    expect(visibleState(other())).not.toBe(visibleState(base));
  });
});

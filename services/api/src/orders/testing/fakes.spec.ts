import { FakeClock } from '../../shared/testing/fake-clock.js';
import { customerDirectoryContract } from './customer-directory.contract.js';
import { FakeCustomerDirectory } from './fake-customer-directory.js';
import { FakeOrderReservations } from './fake-order-reservations.js';
import { snap } from './order-builders.js';
import {
  orderReservationsContract,
  type ReservationsWorld,
} from './order-reservations.contract.js';

function reservationsWorld(): ReservationsWorld {
  const fake = new FakeOrderReservations(new FakeClock());
  return {
    port: fake,
    holdSeconds: 900,
    seed: async (holderRef, reservations) => fake.set(holderRef, reservations),
  };
}

orderReservationsContract('fake en memoria', reservationsWorld);
customerDirectoryContract('fake en memoria', () => new FakeCustomerDirectory());

describe('FakeOrderReservations', () => {
  it('reads registra cada lectura', async () => {
    const fake = new FakeOrderReservations(new FakeClock());
    fake.set('pedido-a', [snap('res-1', 1, 'ACTIVE')]);

    await fake.listByHolder('pedido-a');
    await fake.listByHolder('pedido-b');
    await fake.listByHolder('pedido-a');

    expect(fake.reads).toEqual(['pedido-a', 'pedido-b', 'pedido-a']);
  });

  it('failFor hace lanzar a ese titular', async () => {
    const fake = new FakeOrderReservations(new FakeClock());
    fake.set('pedido-a', [snap('res-1', 1, 'ACTIVE')]);
    fake.failFor('pedido-a');

    await expect(fake.listByHolder('pedido-a')).rejects.toThrow();
    expect(await fake.listByHolder('pedido-b')).toEqual([]);
    expect(fake.reads).toEqual(['pedido-a', 'pedido-b']);
  });
});

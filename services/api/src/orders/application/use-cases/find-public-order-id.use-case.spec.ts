import { randomUUID } from 'node:crypto';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { orderIn } from '../../testing/order-builders.js';
import { FindPublicOrderIdUseCase } from './find-public-order-id.use-case.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const seed = (source: 'WEB' | 'STAFF') => {
    const order = orderIn('PAID', ['SOLD'], { id: randomUUID(), source });
    store.orders.set(order.id, order);
    return order;
  };
  return { seed, useCase: new FindPublicOrderIdUseCase(orders) };
}

describe('FindPublicOrderIdUseCase', () => {
  it('LU «Watch by link code»: por el código de enlace o por el id da el id del pedido WEB', async () => {
    const world = setup();
    const order = world.seed('WEB');

    expect(await world.useCase.execute({ orderId: order.linkCode.value })).toEqual({
      id: order.id,
    });
    expect(await world.useCase.execute({ orderId: order.id })).toEqual({ id: order.id });
  });

  it('LU «Order that cannot be watched»: STAFF, uuid inexistente y abc dan el mismo error', async () => {
    const world = setup();
    const staff = world.seed('STAFF');

    for (const orderId of [staff.id, randomUUID(), 'abc']) {
      await expect(world.useCase.execute({ orderId })).rejects.toBeInstanceOf(OrderNotFoundError);
    }
  });
});

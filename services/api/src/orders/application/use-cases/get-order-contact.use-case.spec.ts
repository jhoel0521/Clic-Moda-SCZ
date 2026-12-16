import { randomUUID } from 'node:crypto';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { FakeCustomerDirectory } from '../../testing/fake-customer-directory.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { ORDER_ID, orderIn } from '../../testing/order-builders.js';
import { GetOrderContactUseCase } from './get-order-contact.use-case.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const directory = new FakeCustomerDirectory();
  const useCase = new GetOrderContactUseCase(orders, directory);
  return { store, orders, directory, useCase };
}

describe('GetOrderContactUseCase', () => {
  it('el contacto trae el teléfono y el nombre de la clienta y el nombre de quien recibe', async () => {
    const world = setup();
    const customerId = await world.directory.register('+59170000001', 'Ana');
    const order = orderIn('RESERVED', ['ACTIVE'], { customerId, recipientName: 'Beatriz' });
    world.store.orders.set(order.id, order);

    expect(await world.useCase.execute(ORDER_ID)).toEqual({
      customerPhone: '+59170000001',
      customerName: 'Ana',
      recipientName: 'Beatriz',
      deliveryAddress: null,
    });
  });

  it('el contacto lleva la dirección de entrega del pedido', async () => {
    const world = setup();
    const customerId = await world.directory.register('+59170000001', 'Ana');
    const options = { customerId, deliveryAddress: 'Calle Sucre 123' };
    const order = orderIn('PAID', ['SOLD'], options);
    world.store.orders.set(order.id, order);

    expect((await world.useCase.execute(ORDER_ID)).deliveryAddress).toBe('Calle Sucre 123');
  });
});

describe('GetOrderContactUseCase, pedidos que no existen', () => {
  it('un id desconocido da OrderNotFoundError', async () => {
    await expect(setup().useCase.execute(randomUUID())).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it('OL «Order id that is not a uuid»: OrderNotFoundError sin llamar al repositorio', async () => {
    const world = setup();
    const findById = vi.spyOn(world.orders, 'findById');
    await expect(world.useCase.execute('abc')).rejects.toBeInstanceOf(OrderNotFoundError);

    expect(findById).not.toHaveBeenCalled();
    expect(world.store.published).toEqual([]);
  });
});

import { randomUUID } from 'node:crypto';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { FakeCustomerDirectory } from '../../testing/fake-customer-directory.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { BASE_TIME, ORDER_ID, orderIn, refundOf, STAFF_ID } from '../../testing/order-builders.js';
import { GetOrderContactUseCase } from './get-order-contact.use-case.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const directory = new FakeCustomerDirectory();
  const useCase = new GetOrderContactUseCase(orders, directory);
  return { store, orders, directory, useCase };
}

const NO_DISPATCH = {
  ...{ recipientPhone: null, deliveryAddress: null, city: null },
  ...{ note: null, tracking: null, returnNote: null, problem: null, refunds: [] },
};

describe('GetOrderContactUseCase', () => {
  it('el contacto trae el teléfono y el nombre de la clienta y el nombre de quien recibe', async () => {
    const world = setup();
    const customerId = await world.directory.register('+59170000001', 'Ana');
    const order = orderIn('RESERVED', ['ACTIVE'], { customerId, recipientName: 'Beatriz' });
    world.store.orders.set(order.id, order);

    expect(await world.useCase.execute(ORDER_ID)).toEqual({
      customerPhone: '+59170000001',
      customerName: 'Ana',
      dispatch: { ...NO_DISPATCH, recipientName: 'Beatriz' },
    });
  });

  it('el contacto lleva la dirección de entrega del pedido', async () => {
    const world = setup();
    const customerId = await world.directory.register('+59170000001', 'Ana');
    const options = { customerId, deliveryAddress: 'Calle Sucre 123' };
    const order = orderIn('PAID', ['SOLD'], options);
    world.store.orders.set(order.id, order);

    const { dispatch } = await world.useCase.execute(ORDER_ID);

    expect(dispatch.deliveryAddress).toBe('Calle Sucre 123');
  });
});

describe('GetOrderContactUseCase, lo que el pedido guarda para el personal', () => {
  it('trae la ciudad, el teléfono de quien recibe, la nota, el seguimiento y el problema', async () => {
    const world = setup();
    const customerId = await world.directory.register('+59170000001', 'Ana');
    const saved = { deliveryCity: 'Tarija', recipientPhone: '+59170000002', tracking: 'TB-88123' };
    const open = { problemKind: 'NOT_RECEIVED' as const, problemAt: BASE_TIME };
    const problem = { ...open, problemBy: STAFF_ID };
    const options = { customerId, warehouseNote: 'va con A-0013', ...saved, ...problem };
    const order = orderIn('PAID', ['SOLD'], { deliveryMode: 'TERMINAL', ...options });
    world.store.orders.set(order.id, order);

    const { dispatch } = await world.useCase.execute(ORDER_ID);

    expect(dispatch).toMatchObject({ city: 'Tarija', recipientPhone: '+59170000002' });
    expect(dispatch).toMatchObject({ note: 'va con A-0013', tracking: 'TB-88123' });
    expect(dispatch.problem).toEqual({ kind: 'NOT_RECEIVED', note: null, at: BASE_TIME });
  });
});

describe('GetOrderContactUseCase, devoluciones', () => {
  it('OR «Staff responses carry the refunds»: trae las devoluciones en orden de no, sin lastKey', async () => {
    const world = setup();
    const customerId = await world.directory.register('+59170000001', 'Ana');
    const lastKey = '55555555-5555-4555-8555-555555555555';
    const refunds = [refundOf({ no: 2 }), refundOf({ no: 1, lastKey })];
    world.store.orders.set(ORDER_ID, orderIn('PAID', ['SOLD'], { customerId, refunds }));

    const { dispatch } = await world.useCase.execute(ORDER_ID);

    expect(dispatch.refunds.map((refund) => refund.no)).toEqual([1, 2]);
    expect(dispatch.refunds[0]).not.toHaveProperty('lastKey');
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

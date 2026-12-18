import { randomUUID } from 'node:crypto';
import type { Order } from '../../domain/entities/order.entity.js';
import { OrderLinkCode } from '../../domain/value-objects/order-link-code.vo.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { orderIn } from '../../testing/order-builders.js';
import { findWebOrder } from './find-web-order.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const seed = (source: 'WEB' | 'STAFF'): Order => {
    const order = orderIn('RESERVED', ['ACTIVE'], { id: randomUUID(), source });
    store.orders.set(order.id, order);
    return order;
  };
  return { orders, seed, find: vi.spyOn(orders, 'findById') };
}

describe('findWebOrder', () => {
  it('encuentra un pedido WEB por su id y por su código de enlace', async () => {
    const world = setup();
    const order = world.seed('WEB');

    const byId = await findWebOrder(world.orders, order.id);
    const byCode = await findWebOrder(world.orders, order.linkCode.value);

    expect([byId?.id, byCode?.id]).toEqual([order.id, order.id]);
  });

  it('LK «Lowercase link»: el código en minúsculas y con letras ambiguas da el mismo pedido', async () => {
    const world = setup();
    const order = world.seed('WEB');

    const found = await findWebOrder(world.orders, order.linkCode.value.toLowerCase());

    expect(found?.id).toBe(order.id);
  });
});

describe('findWebOrder: lo que no se encuentra', () => {
  it('un pedido STAFF no se encuentra ni por su id ni por su código de enlace', async () => {
    const world = setup();
    const staff = world.seed('STAFF');

    expect(await findWebOrder(world.orders, staff.id)).toBeNull();
    expect(await findWebOrder(world.orders, staff.linkCode.value)).toBeNull();
  });

  it('un uuid o un código que no existen dan null', async () => {
    const world = setup();
    world.seed('WEB');

    expect(await findWebOrder(world.orders, randomUUID())).toBeNull();
    expect(await findWebOrder(world.orders, OrderLinkCode.generate().value)).toBeNull();
  });
});

describe('findWebOrder: texto que no es un enlace', () => {
  it('LK «Readable code is not a link»: A-0012, A0012 y abc dan null sin consultar pedidos', async () => {
    const world = setup();
    world.seed('WEB');

    for (const raw of ['A-0012', 'A0012', 'abc', '']) {
      expect(await findWebOrder(world.orders, raw)).toBeNull();
    }
    expect(world.find).not.toHaveBeenCalled();
  });
});

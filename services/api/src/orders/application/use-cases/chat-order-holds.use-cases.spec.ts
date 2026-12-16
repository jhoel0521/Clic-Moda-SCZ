import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { OrderTransitionConflictError } from '../../domain/errors/order.errors.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { InMemoryOrderDeskReader } from '../../testing/in-memory-order-desk.reader.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { BASE_TIME, ORDER_ID, orderIn, resOf, snap } from '../../testing/order-builders.js';
import {
  ExtendChatOrdersForAttachmentUseCase,
  HoldChatOrdersUseCase,
  HoldOrderForCollectionUseCase,
  ReleaseChatOrdersHoldUseCase,
} from './chat-order-holds.use-cases.js';

const PHONE = '+59170000001';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const reservations = new FakeOrderReservations(new FakeClock(BASE_TIME));
  const desk = new InMemoryOrderDeskReader();
  return {
    store,
    reservations,
    desk,
    hold: new HoldChatOrdersUseCase(desk, reservations),
    release: new ReleaseChatOrdersHoldUseCase(desk, reservations),
    attach: new ExtendChatOrdersForAttachmentUseCase(desk, reservations),
    holdOrder: new HoldOrderForCollectionUseCase(orders, reservations),
  };
}
type World = ReturnType<typeof setup>;

// Siembra un pedido del teléfono en la lista del personal, con su reserva ACTIVE y sin vencimiento.
function seedDesk(world: World, status: OrderStatus, phone = PHONE): string {
  const { id } = world.desk.seed({
    ...{ status, source: 'STAFF', createdAt: BASE_TIME, recipientName: null },
    ...{ customer: { phone, name: null }, lines: [] },
  });
  world.reservations.set(id, [snap(resOf(1), 1, 'ACTIVE')]);
  return id;
}

describe('casos de uso del chat sobre pedidos RESERVED del teléfono', () => {
  it('solo recorren los pedidos RESERVED de ese teléfono', async () => {
    const world = setup();
    const reserved = seedDesk(world, 'RESERVED');
    seedDesk(world, 'PAID');
    seedDesk(world, 'RESERVED', '+59170000002');

    expect(await world.hold.execute({ phone: PHONE })).toBe(1);

    expect(world.reservations.collections).toEqual([{ kind: 'HOLD', holderRef: reserved }]);
  });
});

describe('devolver y adjuntar desde el chat', () => {
  it('devolver y adjuntar usan sus propias escrituras', async () => {
    const world = setup();
    const reserved = seedDesk(world, 'RESERVED');
    await world.hold.execute({ phone: PHONE });

    expect(await world.release.execute({ phone: PHONE })).toBe(1);
    expect(await world.attach.execute({ phone: PHONE })).toBe(1);

    expect(world.reservations.collections.map((call) => call.kind)).toEqual([
      ...['HOLD', 'RELEASE', 'ATTACHMENT'],
    ]);
    expect(world.reservations.collections.every((call) => call.holderRef === reserved)).toBe(true);
  });

  it('un teléfono sin pedidos RESERVED da 0 y no llama a inventario', async () => {
    const world = setup();
    seedDesk(world, 'CONFIRMING');

    expect(await world.hold.execute({ phone: PHONE })).toBe(0);
    expect(world.reservations.collections).toEqual([]);
  });
});

describe('HoldOrderForCollectionUseCase', () => {
  it('alarga un pedido RESERVED y lo devuelve', async () => {
    const world = setup();
    world.store.orders.set(ORDER_ID, orderIn('RESERVED', ['ACTIVE']));
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);

    const result = await world.holdOrder.execute({ orderId: ORDER_ID });

    expect(result.status).toBe('RESERVED');
    expect(world.reservations.collections).toEqual([{ kind: 'HOLD', holderRef: ORDER_ID }]);
  });

  it('otro estado es un conflicto y no alarga nada', async () => {
    const world = setup();
    world.store.orders.set(ORDER_ID, orderIn('PAID', ['SOLD']));

    await expect(world.holdOrder.execute({ orderId: ORDER_ID })).rejects.toBeInstanceOf(
      OrderTransitionConflictError
    );
    expect(world.reservations.collections).toEqual([]);
  });
});

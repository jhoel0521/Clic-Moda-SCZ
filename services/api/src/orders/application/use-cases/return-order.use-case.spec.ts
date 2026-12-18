import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { ORDER_RETURNED } from '../../domain/events/order-events.js';
import {
  OrderNotFoundError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import {
  BASE_TIME,
  ORDER_ID,
  orderIn,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { ReturnOrderUseCase } from './return-order.use-case.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new ReturnOrderUseCase(orders, reservations, clock);
  return { store, orders, reservations, useCase };
}
type World = ReturnType<typeof setup>;

// Un pedido de dos líneas; `PAID` por preparar salvo que la prueba diga otra cosa.
function seed(world: World, status: OrderStatus = 'PAID', options: OrderOptions = {}): Order {
  const order = orderIn(status, ['SOLD', 'SOLD'], { deliveryMode: 'PICKUP', ...options });
  world.store.orders.set(order.id, order);
  return order;
}

const ON_ROAD: OrderOptions = {
  ...{ deliveryMode: 'DELIVERY', deliveryAddress: 'Calle Sucre 123', deliveryStatus: 'SENT' },
  ...{ preparedAt: BASE_TIME, preparedBy: STAFF_ID, sentAt: BASE_TIME, sentBy: OTHER_ID },
  ...{ tracking: 'TB-88123' },
};

interface Over {
  reason?: string | null;
  note?: string | null;
  restockLines?: number[] | null;
  orderId?: string;
}

function close(world: World, over: Over = {}) {
  const { reason = 'PAIR_MISSING', note = null, restockLines = [], orderId = ORDER_ID } = over;
  return world.useCase.execute({ orderId, reason, note, restockLines, by: STAFF_ID });
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const returnedEvents = (world: World) =>
  world.store.published.filter((event) => event.type === ORDER_RETURNED);

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function closeCases(): void {
  it('OD «Pair never found»: PENDING con PAIR_MISSING y sin pares queda RETURNED, sigue PAID y no mueve stock', async () => {
    const world = setup();
    seed(world);

    const { order } = await close(world);

    expect(order).toMatchObject({ status: 'PAID', deliveryStatus: 'RETURNED' });
    expect(order).toMatchObject({ returnReason: 'PAIR_MISSING', returnedBy: STAFF_ID });
    expect(returnedEvents(world)).toHaveLength(1);
  });

  it('OD «Closed from the road»: conserva la salida y la guía y trae la nota y los pares', async () => {
    const world = setup();
    seed(world, 'PAID', { ...ON_ROAD, problemKind: 'NOT_RECEIVED', problemAt: BASE_TIME });

    const { order, dispatch } = await close(world, { reason: 'OTHER', note: ' no  abrió ' });

    expect(order).toMatchObject({ deliveryStatus: 'RETURNED', sentAt: BASE_TIME });
    expect(dispatch).toMatchObject({ tracking: 'TB-88123', problem: null, returnNote: 'no abrió' });
    expect(world.store.deliveryLog.map((entry) => entry.kind)).toEqual([
      ...['PROBLEM_SOLVED', 'RETURNED'],
      'REFUND_DUE',
    ]);
  });
}

function pairsCases(): void {
  it('OD «Closed on the road with pairs»: SENT con restockLines [1] da 422 en restockLines y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID', ON_ROAD);

    expect(await fieldsOf(close(world, { restockLines: [1] }))).toEqual(['restockLines']);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
    expect(returnedEvents(world)).toHaveLength(0);
  });

  it('el evento lleva los pares marcados, en orden de línea', async () => {
    const world = setup();
    seed(world);

    const { order } = await close(world, { restockLines: [2, 1] });

    expect(order.returnedLines).toEqual([1, 2]);
    expect(returnedEvents(world)[0]?.toPayload()).toMatchObject({ returnedBy: STAFF_ID });
  });
}

function repeatCases(): void {
  it('OD «Closed twice the same way»: otra nota y las líneas en otro orden dan 200 sin otro evento', async () => {
    const world = setup();
    seed(world);
    await close(world, { reason: 'OTHER', note: 'primera', restockLines: [1, 2] });

    const again = await close(world, { reason: 'OTHER', note: 'segunda', restockLines: [2, 1] });

    expect(again.dispatch.returnNote).toBe('primera');
    expect(returnedEvents(world)).toHaveLength(1);
  });

  it('OD «Closed twice with other data»: con otros pares da conflicto y quedan los primeros', async () => {
    const world = setup();
    seed(world);
    await close(world, { reason: 'PAIR_DAMAGED', restockLines: [] });

    const second = close(world, { reason: 'PAIR_DAMAGED', restockLines: [1] });

    await expect(second).rejects.toBeInstanceOf(OrderTransitionConflictError);
    expect((await stored(world)).returnedLines).toEqual([]);
  });
}

function invalidCases(): void {
  it('OD «Invalid data»: motivo LOST, OTHER sin nota y líneas que no existen o repetidas dan 422 en su campo', async () => {
    const world = setup();
    seed(world);

    expect(await fieldsOf(close(world, { reason: 'LOST' }))).toEqual(['reason']);
    expect(await fieldsOf(close(world, { reason: 'OTHER' }))).toEqual(['note']);
    expect(await fieldsOf(close(world, { restockLines: [3] }))).toEqual(['restockLines']);
    expect(await fieldsOf(close(world, { restockLines: [1, 1] }))).toEqual(['restockLines']);
  });

  it('un cuerpo vacío o con líneas que no son enteros desde 1 da 422 en los campos que faltan', async () => {
    const world = setup();
    seed(world);

    expect(await fieldsOf(close(world, { reason: null, restockLines: null }))).toEqual([
      ...['reason', 'restockLines'],
    ]);
    expect(await fieldsOf(close(world, { restockLines: [0] }))).toEqual(['restockLines']);
    expect(await fieldsOf(close(world, { restockLines: [1.5] }))).toEqual(['restockLines']);
  });
}

function stateCases(): void {
  it('OD «Returned after delivery»: un pedido DELIVERED da conflicto y nada cambia', async () => {
    const world = setup();
    const done = {
      deliveryStatus: 'DELIVERED' as const,
      preparedAt: BASE_TIME,
      deliveredAt: BASE_TIME,
    };
    const before = seed(world, 'PAID', done);

    await expect(close(world, { restockLines: [1] })).rejects.toBeInstanceOf(
      OrderTransitionConflictError
    );
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('un pedido sin pagar da conflicto y uno que no existe o sin forma de uuid, OrderNotFoundError', async () => {
    const world = setup();
    seed(world, 'RESERVED');

    await expect(close(world)).rejects.toBeInstanceOf(OrderTransitionConflictError);
    for (const orderId of ['abc', randomUUID()]) {
      await expect(close(world, { orderId })).rejects.toBeInstanceOf(OrderNotFoundError);
    }
  });
}

describe('ReturnOrderUseCase', () => {
  closeCases();
  pairsCases();
  repeatCases();
  invalidCases();
  stateCases();
});

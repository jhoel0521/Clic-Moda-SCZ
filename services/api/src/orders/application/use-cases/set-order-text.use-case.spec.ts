import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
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
import type { SetOrderTextCommand } from '../dtos/delivery.dtos.js';
import { SetOrderTextUseCase } from './set-order-text.use-case.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new SetOrderTextUseCase(orders, reservations, clock);
  return { store, orders, reservations, useCase };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus, options: OrderOptions = {}): Order {
  const order = orderIn(status, ['SOLD'], { deliveryMode: 'TERMINAL', ...options });
  world.store.orders.set(order.id, order);
  return order;
}

// Un pedido de terminal `PAID` que ya salió.
const SENT: OrderOptions = {
  ...{ deliveryStatus: 'SENT', deliveryCity: 'Cochabamba', preparedAt: BASE_TIME },
  ...{ preparedBy: STAFF_ID, sentAt: BASE_TIME, sentBy: STAFF_ID },
};

type Over = Partial<SetOrderTextCommand>;

function write(world: World, over: Over) {
  const base = { orderId: ORDER_ID, field: 'note' as const, text: null, onlyPaid: false };
  return world.useCase.execute({ ...base, ...over });
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function trackingCases(): void {
  it('OD «Tracking after the terminal»: la guía «TB-88123» de un pedido SENT sale en la respuesta', async () => {
    const world = setup();
    seed(world, 'PAID', SENT);

    const { dispatch } = await write(world, { field: 'tracking', text: 'TB-88123' });

    expect(dispatch.tracking).toBe('TB-88123');
    expect((await stored(world)).tracking).toBe('TB-88123');
  });

  it('OD «Tracking before leaving»: un pedido PREPARED da conflicto y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID', { ...SENT, deliveryStatus: 'PREPARED', sentAt: null });

    const promise = write(world, { field: 'tracking', text: 'TB-88123' });

    await expect(promise).rejects.toBeInstanceOf(OrderTransitionConflictError);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });
}

function noteCases(): void {
  it('OD «Note before payment»: un pedido RESERVED guarda la nota, limpia de espacios', async () => {
    const world = setup();
    seed(world, 'RESERVED');

    const { dispatch } = await write(world, { text: '  llamar   antes ' });

    expect(dispatch.note).toBe('llamar antes');
    expect((await stored(world)).warehouseNote).toBe('llamar antes');
  });

  it('un texto vacío, de puros espacios o null borra la nota; repetir lo mismo no cambia nada', async () => {
    const world = setup();
    seed(world, 'PAID', { warehouseNote: 'llamar antes' });

    for (const text of ['', '   ', null, null]) {
      expect((await write(world, { text })).dispatch.note).toBeNull();
    }
    expect((await stored(world)).warehouseNote).toBeNull();
  });
}

function lengthCases(): void {
  it('una nota de 301 caracteres y una guía de 201 dan 422 en su campo y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID', SENT);

    expect(await fieldsOf(write(world, { text: 'x'.repeat(301) }))).toEqual(['note']);
    expect(await fieldsOf(write(world, { field: 'tracking', text: 'x'.repeat(201) }))).toEqual([
      'tracking',
    ]);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('una nota de 300 y una guía de 200 caracteres caben', async () => {
    const world = setup();
    seed(world, 'PAID', SENT);

    await write(world, { text: 'x'.repeat(300) });
    const { dispatch } = await write(world, { field: 'tracking', text: 'y'.repeat(200) });

    expect([dispatch.note?.length, dispatch.tracking?.length]).toEqual([300, 200]);
  });
}

function notFoundCases(): void {
  it('OD «Dispatch on an unpaid order»: con onlyPaid y un pedido RESERVED da OrderNotFoundError', async () => {
    const world = setup();
    const before = seed(world, 'RESERVED');

    await expect(write(world, { text: 'x', onlyPaid: true })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('un id que no es uuid y uno que no existe dan OrderNotFoundError', async () => {
    const world = setup();

    for (const orderId of ['abc', randomUUID()]) {
      await expect(write(world, { orderId, text: 'x' })).rejects.toBeInstanceOf(OrderNotFoundError);
    }
    expect(world.reservations.reads).toEqual([]);
  });
}

describe('SetOrderTextUseCase', () => {
  trackingCases();
  noteCases();
  lengthCases();
  notFoundCases();
});

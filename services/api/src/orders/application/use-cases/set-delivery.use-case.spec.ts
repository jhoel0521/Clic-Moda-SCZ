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
  resOf,
  snap,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { SetDeliveryUseCase } from './set-delivery.use-case.js';

const ADDRESS = 'Calle Sucre 123';
const EXPIRES = new Date('2026-12-02T10:30:00.000Z');

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new SetDeliveryUseCase(orders, reservations, clock);
  return { store, orders, clock, reservations, useCase };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus, options: OrderOptions = {}): Order {
  const lines = status === 'PAID' ? (['SOLD'] as const) : (['ACTIVE'] as const);
  const order = orderIn(status, lines, { deliveryMode: 'PICKUP', ...options });
  world.store.orders.set(order.id, order);
  return order;
}

interface Over {
  deliveryMode?: string | null;
  address?: string | null;
  onlyPaid?: boolean;
}

function setDelivery(world: World, over: Over) {
  const { deliveryMode = 'DELIVERY', address = null, onlyPaid = false } = over;
  return world.useCase.execute({ orderId: ORDER_ID, deliveryMode, address, onlyPaid });
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function savedCases(): void {
  it('DL «Address of a home delivery»: limpia la dirección y deja el pedido PAID a domicilio', async () => {
    const world = setup();
    seed(world, 'PAID');

    const result = await setDelivery(world, { address: '  Calle Sucre 123,   Equipetrol ' });

    expect(result.order).toMatchObject({ status: 'PAID', deliveryMode: 'DELIVERY' });
    expect(result.deliveryAddress).toBe('Calle Sucre 123, Equipetrol');
    expect((await stored(world)).deliveryAddress).toBe('Calle Sucre 123, Equipetrol');
  });

  it('DL «Delivery set before payment»: las líneas traen su reserva y el paso sigue PENDING', async () => {
    const world = setup();
    seed(world, 'RESERVED');
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE', { expiresAt: EXPIRES })]);

    const { order } = await setDelivery(world, { address: ADDRESS });

    expect(order).toMatchObject({ status: 'RESERVED', deliveryStatus: 'PENDING' });
    expect(order.lines[0]).toMatchObject({ reservationStatus: 'ACTIVE', expiresAt: EXPIRES });
  });
}

function pickupCases(): void {
  it('DL «Switch to pickup»: el pedido queda de recojo y sin dirección', async () => {
    const world = setup();
    seed(world, 'PAID', { deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS });

    const result = await setDelivery(world, { deliveryMode: 'PICKUP' });

    expect(result.order.deliveryMode).toBe('PICKUP');
    expect(result.deliveryAddress).toBeNull();
    expect((await stored(world)).deliveryAddress).toBeNull();
  });

  it('DL «Pickup ignores the address»: PICKUP con una dirección la deja nula', async () => {
    const world = setup();
    seed(world, 'RESERVED', { deliveryMode: 'DELIVERY' });

    const result = await setDelivery(world, { deliveryMode: 'PICKUP', address: ADDRESS });

    expect([result.order.deliveryMode, result.deliveryAddress]).toEqual(['PICKUP', null]);
  });
}

function validationCases(): void {
  it('DL «Address too short or missing»: «abc» y sin dirección dan 422 en address y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID');

    expect(await fieldsOf(setDelivery(world, { address: 'abc' }))).toEqual(['address']);
    expect(await fieldsOf(setDelivery(world, { address: null }))).toEqual(['address']);
    expect(await fieldsOf(setDelivery(world, { address: 'x'.repeat(301) }))).toEqual(['address']);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('DL «Unknown mode»: MOTO, vacío y ausente dan 422 en deliveryMode', async () => {
    const world = setup();
    seed(world, 'PAID');

    for (const deliveryMode of ['MOTO', '', null, 'delivery']) {
      expect(await fieldsOf(setDelivery(world, { deliveryMode, address: ADDRESS }))).toEqual([
        'deliveryMode',
      ]);
    }
  });
}

function refusedCases(): void {
  it('DL «Delivered order»: un pedido DELIVERED da conflicto y nada cambia', async () => {
    const world = setup();
    const delivered = {
      ...{ deliveryStatus: 'DELIVERED' as const, preparedAt: BASE_TIME, preparedBy: STAFF_ID },
      ...{ deliveredAt: BASE_TIME, deliveredBy: STAFF_ID },
    };
    const before = seed(world, 'PAID', delivered);

    await expect(setDelivery(world, { address: ADDRESS })).rejects.toBeInstanceOf(
      OrderTransitionConflictError
    );
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it.each<OrderStatus>(['CANCELLED', 'REJECTED'])('un pedido %s da conflicto', async (status) => {
    const world = setup();
    seed(world, status);

    await expect(setDelivery(world, { address: ADDRESS })).rejects.toBeInstanceOf(
      OrderTransitionConflictError
    );
  });
}

function notFoundCases(): void {
  it('con onlyPaid y un pedido RESERVED: OrderNotFoundError y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'RESERVED');

    await expect(setDelivery(world, { address: ADDRESS, onlyPaid: true })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('un id que no es uuid y uno que no existe dan OrderNotFoundError', async () => {
    const world = setup();
    const base = { deliveryMode: 'PICKUP', address: null, onlyPaid: false };

    for (const orderId of ['abc', randomUUID()]) {
      await expect(world.useCase.execute({ ...base, orderId })).rejects.toBeInstanceOf(
        OrderNotFoundError
      );
    }
    expect(world.reservations.reads).toEqual([]);
  });
}

describe('SetDeliveryUseCase', () => {
  savedCases();
  pickupCases();
  validationCases();
  refusedCases();
  notFoundCases();
});

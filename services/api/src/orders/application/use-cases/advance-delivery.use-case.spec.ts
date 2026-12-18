import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  DeliveryAddressMissingError,
  DeliveryProblemOpenError,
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
import type { DeliveryStep } from '../dtos/delivery.dtos.js';
import { AdvanceDeliveryUseCase } from './advance-delivery.use-case.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const DELIVERED_AT = new Date('2026-12-02T09:00:00.000Z');

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new AdvanceDeliveryUseCase(orders, reservations, clock);
  return { store, orders, clock, reservations, useCase };
}
type World = ReturnType<typeof setup>;

// Un pedido de una línea en el estado dado, de recojo salvo que la prueba diga otra cosa.
function seed(world: World, status: OrderStatus, options: OrderOptions = {}): Order {
  const lines = status === 'PAID' ? (['SOLD'] as const) : (['ACTIVE'] as const);
  const order = orderIn(status, lines, { deliveryMode: 'PICKUP', ...options });
  world.store.orders.set(order.id, order);
  return order;
}

const preparedOptions = (): OrderOptions => ({
  ...{ deliveryStatus: 'PREPARED', preparedAt: DELIVERED_AT, preparedBy: STAFF_ID },
});

const deliveredOptions = (): OrderOptions => ({
  ...preparedOptions(),
  ...{ deliveryStatus: 'DELIVERED', deliveredAt: DELIVERED_AT, deliveredBy: OTHER_ID },
});

function advance(world: World, step: DeliveryStep, over: { by?: string; onlyPaid?: boolean } = {}) {
  const { by = STAFF_ID, onlyPaid = false } = over;
  return world.useCase.execute({ orderId: ORDER_ID, step, by, onlyPaid });
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;

function preparedCases(): void {
  it('DL «Pickup order prepared»: pasa a PREPARED con la hora y la persona, y sigue PAID', async () => {
    const world = setup();
    seed(world, 'PAID');

    const { order } = await advance(world, 'PREPARED');

    expect(order).toMatchObject({ status: 'PAID', deliveryStatus: 'PREPARED' });
    expect([order.preparedAt, order.preparedBy]).toEqual([BASE_TIME, STAFF_ID]);
    expect((await stored(world)).deliveryStatus).toBe('PREPARED');
  });

  it('DL «Prepared twice»: la segunda vez no cambia nada y queda la primera persona', async () => {
    const world = setup();
    seed(world, 'PAID');
    const first = await advance(world, 'PREPARED');
    world.clock.advance(60_000);

    const second = await advance(world, 'PREPARED', { by: OTHER_ID });

    expect(second.order).toEqual(first.order);
    expect(second.order.preparedBy).toBe(STAFF_ID);
  });
}

function preparedLateCases(): void {
  it('DL «Prepared after delivered»: sigue DELIVERED y ninguna hora ni persona cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID', deliveredOptions());

    const { order } = await advance(world, 'PREPARED', { by: OTHER_ID });

    expect(order.deliveryStatus).toBe('DELIVERED');
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });
}

function refusedCases(): void {
  it('DL «Home delivery without address»: DeliveryAddressMissingError y el paso sigue PENDING', async () => {
    const world = setup();
    seed(world, 'PAID', { deliveryMode: 'DELIVERY' });

    await expect(advance(world, 'PREPARED')).rejects.toBeInstanceOf(DeliveryAddressMissingError);
    expect((await stored(world)).deliveryStatus).toBe('PENDING');
  });

  it('a domicilio con dirección se prepara', async () => {
    const world = setup();
    seed(world, 'PAID', { deliveryMode: 'DELIVERY', deliveryAddress: 'Calle Sucre 123' });

    expect((await advance(world, 'PREPARED')).order.deliveryStatus).toBe('PREPARED');
  });

  it('DL «Unpaid order»: un CONFIRMING da conflicto y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'CONFIRMING');

    await expect(advance(world, 'PREPARED')).rejects.toBeInstanceOf(OrderTransitionConflictError);
    await expect(advance(world, 'DELIVERED')).rejects.toBeInstanceOf(OrderTransitionConflictError);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });
}

function deliveredCases(): void {
  it('DL «Delivered»: de PREPARED pasa a DELIVERED con su hora y su persona', async () => {
    const world = setup();
    seed(world, 'PAID', preparedOptions());
    world.clock.advance(3_600_000);

    const { order } = await advance(world, 'DELIVERED', { by: OTHER_ID });

    expect(order).toMatchObject({ status: 'PAID', deliveryStatus: 'DELIVERED' });
    expect([order.deliveredBy, order.deliveredAt]).toEqual([OTHER_ID, world.clock.now()]);
    expect(order.preparedBy).toBe(STAFF_ID);
  });

  it('entregar dos veces no cambia nada: queda la primera entrega', async () => {
    const world = setup();
    seed(world, 'PAID', preparedOptions());
    const first = await advance(world, 'DELIVERED');
    world.clock.advance(60_000);

    const second = await advance(world, 'DELIVERED', { by: OTHER_ID });

    expect(second.order).toEqual(first.order);
  });

  it('DL «Skipping a step»: de PENDING da conflicto y el paso sigue PENDING', async () => {
    const world = setup();
    seed(world, 'PAID');

    await expect(advance(world, 'DELIVERED')).rejects.toBeInstanceOf(OrderTransitionConflictError);
    expect((await stored(world)).deliveryStatus).toBe('PENDING');
  });
}

function notFoundCases(): void {
  it('con onlyPaid y un pedido RESERVED: OrderNotFoundError y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'RESERVED');

    for (const step of ['PREPARED', 'DELIVERED'] as const) {
      await expect(advance(world, step, { onlyPaid: true })).rejects.toBeInstanceOf(
        OrderNotFoundError
      );
    }
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('con onlyPaid y un pedido PAID funciona', async () => {
    const world = setup();
    seed(world, 'PAID');

    expect((await advance(world, 'PREPARED', { onlyPaid: true })).order.deliveryStatus).toBe(
      'PREPARED'
    );
  });
}

function notFoundIdCases(): void {
  it('un id que no es uuid da OrderNotFoundError sin llamar al repositorio ni a las reservas', async () => {
    const world = setup();
    const modify = vi.spyOn(world.orders, 'modify');
    const command = { orderId: 'abc', step: 'PREPARED' as const, by: STAFF_ID, onlyPaid: false };

    await expect(world.useCase.execute(command)).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(modify).not.toHaveBeenCalled();
    expect(world.reservations.reads).toEqual([]);
  });

  it('un pedido que no existe da OrderNotFoundError', async () => {
    const world = setup();
    const command = { orderId: randomUUID(), step: 'DELIVERED' as const, by: STAFF_ID };

    await expect(world.useCase.execute({ ...command, onlyPaid: false })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
  });
}

function responseCases(): void {
  it('las líneas de la respuesta traen el estado de sus reservas', async () => {
    const world = setup();
    seed(world, 'PAID');
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'SOLD')]);

    const { order } = await advance(world, 'PREPARED');

    expect(order.lines[0]).toMatchObject({ lineNo: 1, reservationStatus: 'SOLD' });
  });

  it('la dirección de entrega sale aparte, nunca dentro del pedido', async () => {
    const world = setup();
    seed(world, 'PAID', { deliveryMode: 'DELIVERY', deliveryAddress: 'Calle Sucre 123' });

    const result = await advance(world, 'PREPARED');

    expect(result.dispatch.deliveryAddress).toBe('Calle Sucre 123');
    expect(Object.keys(result.order)).not.toContain('deliveryAddress');
  });
}

const ROAD = { deliveryMode: 'DELIVERY' as const, deliveryAddress: 'Calle Sucre 123' };

function sentCases(): void {
  it('OD «Handed to Yango»: de PREPARED pasa a SENT con su hora y su persona', async () => {
    const world = setup();
    seed(world, 'PAID', { ...ROAD, ...preparedOptions() });
    world.clock.advance(3_600_000);

    const { order } = await advance(world, 'SENT', { by: OTHER_ID });

    expect(order).toMatchObject({ status: 'PAID', deliveryStatus: 'SENT' });
    expect([order.sentBy, order.sentAt]).toEqual([OTHER_ID, world.clock.now()]);
  });

  it('OD «Pickup never leaves»: un recojo PREPARED y uno DELIVERED dan conflicto y nada cambia', async () => {
    for (const options of [preparedOptions(), deliveredOptions()]) {
      const world = setup();
      const before = seed(world, 'PAID', options);

      await expect(advance(world, 'SENT')).rejects.toBeInstanceOf(OrderTransitionConflictError);
      expect((await stored(world)).snapshot()).toEqual(before.snapshot());
    }
  });

  it('OD «Two people at the same time»: las dos reciben 200 y hay una sola entrada', async () => {
    const world = setup();
    seed(world, 'PAID', { ...ROAD, ...preparedOptions() });

    await Promise.all([advance(world, 'SENT'), advance(world, 'SENT', { by: OTHER_ID })]);

    expect(world.store.deliveryLog.filter((entry) => entry.kind === 'SENT')).toHaveLength(1);
  });
}

function roadCases(): void {
  it('OD «Home delivery goes through the road»: preparado, salió y entregado a las 10, 11 y 12', async () => {
    const world = setup();
    seed(world, 'PAID', ROAD);

    for (const step of ['PREPARED', 'SENT', 'DELIVERED'] as const) {
      await advance(world, step);
      world.clock.advance(3_600_000);
    }

    expect(await stored(world)).toMatchObject({ deliveryStatus: 'DELIVERED' });
    expect((await stored(world)).sentAt).toEqual(new Date(BASE_TIME.getTime() + 3_600_000));
  });

  it('OD «Delivered» desde SENT: un domicilio en camino se entrega y entregar dos veces no cambia nada', async () => {
    const world = setup();
    const onRoad = { deliveryStatus: 'SENT' as const, sentAt: BASE_TIME, sentBy: OTHER_ID };
    seed(world, 'PAID', { ...ROAD, ...preparedOptions(), ...onRoad });

    const first = await advance(world, 'DELIVERED');
    const second = await advance(world, 'DELIVERED', { by: OTHER_ID });

    expect(second.order).toEqual(first.order);
  });
}

function problemCases(): void {
  it('OD «Pair not found»: con un problema abierto avanzar da DeliveryProblemOpenError y el paso sigue', async () => {
    const world = setup();
    const problem = {
      problemKind: 'PAIR_MISSING' as const,
      problemAt: BASE_TIME,
      problemBy: OTHER_ID,
    };
    seed(world, 'PAID', problem);

    await expect(advance(world, 'PREPARED')).rejects.toBeInstanceOf(DeliveryProblemOpenError);
    expect((await stored(world)).deliveryStatus).toBe('PENDING');
  });
}

describe('AdvanceDeliveryUseCase', () => {
  sentCases();
  roadCases();
  problemCases();
  preparedCases();
  preparedLateCases();
  refusedCases();
  deliveredCases();
  notFoundCases();
  notFoundIdCases();
  responseCases();
});

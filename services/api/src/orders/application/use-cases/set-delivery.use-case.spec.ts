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
import type { SetDeliveryCommand } from '../dtos/delivery.dtos.js';
import { SetDeliveryUseCase } from './set-delivery.use-case.js';

const ADDRESS = 'Calle Sucre 123';
const EXPIRES = new Date('2026-12-02T10:30:00.000Z');
// Hoy es 17/12 a las 10:00 en La Paz.
const NOW = new Date('2026-12-17T14:00:00.000Z');
const FRIDAY_3PM = '2026-12-19T15:00:00-04:00';

function setup(now: Date = BASE_TIME) {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(now);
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

type Over = Partial<SetDeliveryCommand>;

function setDelivery(world: World, over: Over) {
  const base = { orderId: ORDER_ID, by: STAFF_ID, deliveryMode: 'DELIVERY', onlyPaid: false };
  return world.useCase.execute({ ...base, ...over });
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function savedCases(): void {
  it('OD «Address of a home delivery»: limpia la dirección y deja el pedido PAID a domicilio', async () => {
    const world = setup();
    seed(world, 'PAID');

    const result = await setDelivery(world, { address: '  Calle Sucre 123,   Equipetrol ' });

    expect(result.order).toMatchObject({ status: 'PAID', deliveryMode: 'DELIVERY' });
    expect(result.dispatch.deliveryAddress).toBe('Calle Sucre 123, Equipetrol');
    expect((await stored(world)).deliveryAddress).toBe('Calle Sucre 123, Equipetrol');
  });

  it('OD «Delivery set before payment»: las líneas traen su reserva y el paso sigue PENDING', async () => {
    const world = setup();
    seed(world, 'RESERVED');
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE', { expiresAt: EXPIRES })]);

    const { order } = await setDelivery(world, { address: ADDRESS });

    expect(order).toMatchObject({ status: 'RESERVED', deliveryStatus: 'PENDING' });
    expect(order.lines[0]).toMatchObject({ reservationStatus: 'ACTIVE', expiresAt: EXPIRES });
  });
}

function pickupCases(): void {
  it('OD «Switch to pickup»: el pedido queda de recojo y sin dirección', async () => {
    const world = setup();
    seed(world, 'PAID', { deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS });

    const result = await setDelivery(world, { deliveryMode: 'PICKUP' });

    expect(result.order.deliveryMode).toBe('PICKUP');
    expect(result.dispatch.deliveryAddress).toBeNull();
    expect((await stored(world)).deliveryAddress).toBeNull();
  });

  it('OD «Pickup ignores the address»: PICKUP con una dirección la deja nula', async () => {
    const world = setup();
    seed(world, 'RESERVED', { deliveryMode: 'DELIVERY' });

    const result = await setDelivery(world, { deliveryMode: 'PICKUP', address: ADDRESS });

    expect([result.order.deliveryMode, result.dispatch.deliveryAddress]).toEqual(['PICKUP', null]);
  });
}

function onlyNameCases(): void {
  it('OD «Only the name changes»: el nombre cambia y la cita y el teléfono siguen iguales', async () => {
    const world = setup(NOW);
    const kept = { pickupAt: new Date(FRIDAY_3PM), recipientPhone: '+59170000002' };
    seed(world, 'PAID', kept);

    const { dispatch, order } = await setDelivery(world, {
      ...{ deliveryMode: 'PICKUP', recipientName: 'Luis' },
    });

    expect(dispatch).toMatchObject({ recipientName: 'Luis', recipientPhone: '+59170000002' });
    expect(order.pickupAt).toEqual(new Date(FRIDAY_3PM));
  });

  it('el mismo dato guardado dos veces no anota historial; cambiar solo la ciudad anota `city`', async () => {
    const world = setup();
    seed(world, 'PAID', { deliveryMode: 'TERMINAL', deliveryCity: 'Cochabamba' });
    const terminal = { deliveryMode: 'TERMINAL', city: 'Cochabamba' };

    await setDelivery(world, terminal);
    await setDelivery(world, { ...terminal, city: 'Tarija' });

    expect(world.store.deliveryLog.map((entry) => [entry.kind, entry.detail])).toEqual([
      ['DELIVERY_CHANGED', 'city'],
    ]);
  });
}

function terminalCases(): void {
  it('OD «Terminal with its data»: ciudad, quien recibe y su teléfono quedan en el contacto', async () => {
    const world = setup();
    seed(world, 'PAID');

    const { dispatch } = await setDelivery(world, {
      ...{ deliveryMode: 'TERMINAL', city: 'Cochabamba', recipientName: 'Luis Rojas' },
      recipientPhone: '+59170000002',
    });

    expect(dispatch).toMatchObject({ city: 'Cochabamba', recipientName: 'Luis Rojas' });
    expect(dispatch.recipientPhone).toBe('+59170000002');
  });

  it('OD «Changed when it is already packed»: un recojo PREPARED con cita pasa a terminal sin cita', async () => {
    const world = setup(NOW);
    const packed = { deliveryStatus: 'PREPARED' as const, preparedAt: NOW, preparedBy: STAFF_ID };
    seed(world, 'PAID', { ...packed, pickupAt: new Date(FRIDAY_3PM) });

    const { order } = await setDelivery(world, {
      ...{ deliveryMode: 'TERMINAL', city: 'Cochabamba', recipientName: 'Luis Rojas' },
    });

    expect(order).toMatchObject({ deliveryStatus: 'PREPARED', deliveryMode: 'TERMINAL' });
    expect(order.pickupAt).toBeNull();
  });
}

function roadCases(): void {
  it('OD «Already on the road»: corregir la dirección conserva la guía y cambiar a PICKUP da conflicto', async () => {
    const world = setup();
    const road = { deliveryStatus: 'SENT' as const, sentAt: BASE_TIME, sentBy: STAFF_ID };
    const kept = { deliveryMode: 'DELIVERY' as const, deliveryAddress: ADDRESS, tracking: 'TB-1' };
    seed(world, 'PAID', { ...road, ...kept, preparedAt: BASE_TIME, preparedBy: STAFF_ID });

    const fixed = await setDelivery(world, { address: 'Calle Sucre 456' });
    const switched = setDelivery(world, { deliveryMode: 'PICKUP' });

    expect(fixed.dispatch).toMatchObject({ deliveryAddress: 'Calle Sucre 456', tracking: 'TB-1' });
    expect(fixed.order.sentAt).toEqual(BASE_TIME);
    await expect(switched).rejects.toBeInstanceOf(OrderTransitionConflictError);
    expect((await stored(world)).deliveryMode).toBe('DELIVERY');
  });
}

function validationCases(): void {
  it('OD «Address too short or missing»: «abc» y sin dirección dan 422 en address y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID');

    expect(await fieldsOf(setDelivery(world, { address: 'abc' }))).toEqual(['address']);
    expect(await fieldsOf(setDelivery(world, {}))).toEqual(['address']);
    expect(await fieldsOf(setDelivery(world, { address: 'x'.repeat(301) }))).toEqual(['address']);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
    expect(world.store.deliveryLog).toEqual([]);
  });

  it('OD «Required data sent as null»: address null en un PREPARED con dirección da 422 y sigue igual', async () => {
    const world = setup();
    const packed = {
      deliveryStatus: 'PREPARED' as const,
      preparedAt: BASE_TIME,
      preparedBy: STAFF_ID,
    };
    seed(world, 'PAID', { ...packed, deliveryMode: 'DELIVERY', deliveryAddress: ADDRESS });

    expect(await fieldsOf(setDelivery(world, { address: null }))).toEqual(['address']);
    expect((await stored(world)).deliveryAddress).toBe(ADDRESS);
  });
}

function modeCases(): void {
  it('OD «Unknown mode»: MOTO, vacío, ausente y en minúsculas dan 422 en deliveryMode', async () => {
    const world = setup();
    seed(world, 'PAID');

    for (const deliveryMode of ['MOTO', '', null, undefined, 'delivery']) {
      const fields = await fieldsOf(setDelivery(world, { deliveryMode, address: ADDRESS }));
      expect(fields).toEqual(['deliveryMode']);
    }
  });

  it('OD «Missing data»: TERMINAL sin ciudad ni nombre y con el teléfono «123» da 422 en los tres', async () => {
    const world = setup();
    const before = seed(world, 'PAID', { recipientName: null });

    const fields = await fieldsOf(
      setDelivery(world, { deliveryMode: 'TERMINAL', recipientPhone: '123' })
    );

    expect(fields.sort()).toEqual(['city', 'recipientName', 'recipientPhone']);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });
}

function mergedCases(): void {
  it('un solo 422 junta el error de forma y el del dominio, uno por campo', async () => {
    const world = setup();
    seed(world, 'PAID', { recipientName: null });

    const fields = await fieldsOf(setDelivery(world, { deliveryMode: 'TERMINAL', city: 'x' }));

    expect(fields).toEqual(['city', 'recipientName']);
  });

  it('el 422 va antes que el 409: un pedido entregado con una dirección corta da 422', async () => {
    const world = setup();
    const done = {
      deliveryStatus: 'DELIVERED' as const,
      preparedAt: BASE_TIME,
      preparedBy: STAFF_ID,
    };
    seed(world, 'PAID', { ...done, deliveredAt: BASE_TIME, deliveredBy: STAFF_ID });

    expect(await fieldsOf(setDelivery(world, { address: 'abc' }))).toEqual(['address']);
  });
}

function appointmentCases(): void {
  it('OD «Appointment saved»: la cita del 19/12 a las 15:00 queda en pickupAt', async () => {
    const world = setup(NOW);
    seed(world, 'PAID');

    const { order } = await setDelivery(world, { deliveryMode: 'PICKUP', pickupAt: FRIDAY_3PM });

    expect(order.pickupAt).toEqual(new Date('2026-12-19T19:00:00.000Z'));
  });

  it('OD «Outside opening hours»: 7:30, 22:30, ayer, dentro de 15 días y sin desfase dan 422 en pickupAt', async () => {
    const world = setup(NOW);
    seed(world, 'PAID');
    const late = ['2026-12-19T07:30:00-04:00', '2026-12-19T22:30:00-04:00'];
    const days = ['2026-12-16T15:00:00-04:00', '2027-01-01T15:00:00-04:00', '2026-12-19T15:00:00'];

    for (const pickupAt of [...late, ...days]) {
      expect(await fieldsOf(setDelivery(world, { deliveryMode: 'PICKUP', pickupAt }))).toEqual([
        'pickupAt',
      ]);
    }
  });
}

function pastAppointmentCases(): void {
  it('OD «Edit after the appointment passed»: la misma cita ya pasada se acepta; una nueva pasada, no', async () => {
    const world = setup(NOW);
    const yesterday = '2026-12-16T15:00:00-04:00';
    seed(world, 'PAID', { pickupAt: new Date(yesterday) });
    const same = { deliveryMode: 'PICKUP', recipientName: 'Luis', pickupAt: yesterday };

    expect((await setDelivery(world, same)).dispatch.recipientName).toBe('Luis');
    const other = { ...same, pickupAt: '2026-12-16T16:00:00-04:00' };
    expect(await fieldsOf(setDelivery(world, other))).toEqual(['pickupAt']);
  });
}

function refusedCases(): void {
  it('OD «Delivered order»: un pedido DELIVERED da conflicto y nada cambia', async () => {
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
  it('OD «Dispatch on an unpaid order»: con onlyPaid y un pedido RESERVED da OrderNotFoundError', async () => {
    const world = setup();
    const before = seed(world, 'RESERVED');

    await expect(setDelivery(world, { address: ADDRESS, onlyPaid: true })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('un id que no es uuid y uno que no existe dan OrderNotFoundError', async () => {
    const world = setup();

    for (const orderId of ['abc', randomUUID()]) {
      const promise = setDelivery(world, { orderId, deliveryMode: 'PICKUP' });
      await expect(promise).rejects.toBeInstanceOf(OrderNotFoundError);
    }
    expect(world.reservations.reads).toEqual([]);
  });
}

describe('SetDeliveryUseCase', () => {
  savedCases();
  pickupCases();
  onlyNameCases();
  terminalCases();
  roadCases();
  validationCases();
  modeCases();
  mergedCases();
  appointmentCases();
  pastAppointmentCases();
  refusedCases();
  notFoundCases();
});

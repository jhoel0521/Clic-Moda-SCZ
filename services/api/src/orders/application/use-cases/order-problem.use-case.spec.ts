import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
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
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { AdvanceDeliveryUseCase } from './advance-delivery.use-case.js';
import { OrderProblemUseCase } from './order-problem.use-case.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const ADDRESS = 'Calle Sucre 123';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new OrderProblemUseCase(orders, reservations, clock);
  const advance = new AdvanceDeliveryUseCase(orders, reservations, clock);
  return { store, orders, reservations, useCase, advance };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus, options: OrderOptions = {}): Order {
  const order = orderIn(status, ['SOLD'], { deliveryAddress: ADDRESS, ...options });
  world.store.orders.set(order.id, order);
  return order;
}

interface Over {
  kind?: string | null;
  note?: string | null;
  by?: string;
  onlyPaid?: boolean;
  orderId?: string;
}

function report(world: World, over: Over = {}) {
  const { kind = 'PAIR_MISSING', note = null, by = STAFF_ID, onlyPaid = false } = over;
  const orderId = over.orderId ?? ORDER_ID;
  return world.useCase.execute({ action: 'REPORT', orderId, kind, note, by, onlyPaid });
}

const solve = (world: World, by = STAFF_ID) =>
  world.useCase.execute({ action: 'SOLVE', orderId: ORDER_ID, by, onlyPaid: false });

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const logKinds = (world: World): string[] => world.store.deliveryLog.map((entry) => entry.kind);

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function stopCases(): void {
  it('OD «Pair not found»: con el problema abierto, marcar «preparado» da 409 DELIVERY_PROBLEM_OPEN', async () => {
    const world = setup();
    seed(world, 'PAID');
    await report(world, { by: OTHER_ID });

    const prepared = {
      orderId: ORDER_ID,
      step: 'PREPARED' as const,
      by: STAFF_ID,
      onlyPaid: false,
    };

    await expect(world.advance.execute(prepared)).rejects.toBeInstanceOf(DeliveryProblemOpenError);
    expect((await stored(world)).deliveryStatus).toBe('PENDING');
  });
}

function solvedCases(): void {
  it('OD «Solved»: resuelto el problema, el pedido se marca «preparado» y el historial guarda las dos anotaciones', async () => {
    const world = setup();
    seed(world, 'PAID');
    await report(world);

    const { dispatch } = await solve(world);
    await world.advance.execute({
      orderId: ORDER_ID,
      step: 'PREPARED',
      by: STAFF_ID,
      onlyPaid: false,
    });

    expect(dispatch.problem).toBeNull();
    expect(logKinds(world)).toEqual(['PROBLEM', 'PROBLEM_SOLVED', 'PREPARED']);
  });
}

function repeatCases(): void {
  it('OD «Reported twice»: las dos reciben 200 y el historial tiene una sola anotación, la de Despacho', async () => {
    const world = setup();
    seed(world, 'PAID');

    await report(world, { by: OTHER_ID });
    const { dispatch } = await report(world, { by: STAFF_ID });

    expect(logKinds(world)).toEqual(['PROBLEM']);
    expect(world.store.deliveryLog[0]?.by).toBe(OTHER_ID);
    expect(dispatch.problem).toMatchObject({ kind: 'PAIR_MISSING', note: null });
  });

  it('un problema distinto reemplaza al anterior y resolver sin problema es 200 sin anotar', async () => {
    const world = setup();
    seed(world, 'PAID');

    await report(world);
    const { dispatch } = await report(world, { kind: 'PAIR_DAMAGED', note: ' con  rayón ' });
    await solve(world);
    await solve(world);

    expect(dispatch.problem).toMatchObject({ kind: 'PAIR_DAMAGED', note: 'con rayón' });
    expect(logKinds(world)).toEqual(['PROBLEM', 'PROBLEM', 'PROBLEM_SOLVED']);
  });
}

function invalidCases(): void {
  it('OD «Unknown or unexplained»: `kind` LOST da 422 en kind y OTHER sin nota, en note', async () => {
    const world = setup();
    const before = seed(world, 'PAID');

    expect(await fieldsOf(report(world, { kind: 'LOST' }))).toEqual(['kind']);
    expect(await fieldsOf(report(world, { kind: 'OTHER' }))).toEqual(['note']);
    expect(await fieldsOf(report(world, { kind: 'OTHER', note: '   ' }))).toEqual(['note']);
    expect(await fieldsOf(report(world, { kind: null, note: null }))).toEqual(['kind']);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('una nota de 301 caracteres da 422 en note y una de 300 cabe con OTHER', async () => {
    const world = setup();
    seed(world, 'PAID');

    expect(await fieldsOf(report(world, { note: 'x'.repeat(301) }))).toEqual(['note']);
    const { dispatch } = await report(world, { kind: 'OTHER', note: 'x'.repeat(300) });

    expect(dispatch.problem?.kind).toBe('OTHER');
  });
}

function stateCases(): void {
  it('OD «Back while there is a problem»: un pedido PREPARED puede tener el problema abierto', async () => {
    const world = setup();
    const packed = {
      deliveryStatus: 'PREPARED' as const,
      preparedAt: BASE_TIME,
      preparedBy: OTHER_ID,
    };
    seed(world, 'PAID', packed);

    const { order } = await report(world, { kind: 'NOT_RECEIVED' });

    expect(order.deliveryStatus).toBe('PREPARED');
  });

  it('un pedido entregado o sin pagar da conflicto', async () => {
    const delivered = { deliveryStatus: 'DELIVERED' as const, deliveredAt: BASE_TIME };
    for (const [status, options] of [
      ['PAID', delivered],
      ['RESERVED', {}],
    ] as const) {
      const world = setup();
      seed(world, status, options);

      await expect(report(world)).rejects.toBeInstanceOf(OrderTransitionConflictError);
    }
  });
}

function notFoundCases(): void {
  it('con onlyPaid y un pedido RESERVED da OrderNotFoundError antes que el 422', async () => {
    const world = setup();
    seed(world, 'RESERVED');

    await expect(report(world, { onlyPaid: true, kind: 'LOST' })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
  });

  it('un id que no es uuid y uno que no existe dan OrderNotFoundError', async () => {
    const world = setup();

    for (const orderId of ['abc', randomUUID()]) {
      await expect(report(world, { orderId })).rejects.toBeInstanceOf(OrderNotFoundError);
    }
  });
}

describe('OrderProblemUseCase', () => {
  stopCases();
  solvedCases();
  repeatCases();
  invalidCases();
  stateCases();
  notFoundCases();
});

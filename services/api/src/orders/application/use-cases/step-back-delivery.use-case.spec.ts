import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  OrderNotFoundError,
  OrderRefundConflictError,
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
  refundOf,
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import { StepBackDeliveryUseCase } from './step-back-delivery.use-case.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const T_PREPARED = new Date('2026-12-02T09:00:00.000Z');
const T_SENT = new Date('2026-12-02T09:30:00.000Z');
const T_DELIVERED = new Date('2026-12-02T09:45:00.000Z');
const ROAD = { deliveryMode: 'DELIVERY' as const, deliveryAddress: 'Calle Sucre 123' };

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new StepBackDeliveryUseCase(orders, reservations, clock);
  return { store, orders, clock, reservations, useCase };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus, options: OrderOptions = {}): Order {
  const order = orderIn(status, ['SOLD'], { deliveryMode: 'PICKUP', ...options });
  world.store.orders.set(order.id, order);
  return order;
}

// Un pedido entregado: de recojo, o a domicilio con el paso «salió» si `road`.
function delivered(road = false): OrderOptions {
  const steps = {
    deliveryStatus: 'DELIVERED' as const,
    preparedAt: T_PREPARED,
    preparedBy: STAFF_ID,
  };
  const sent = road ? { ...ROAD, sentAt: T_SENT, sentBy: STAFF_ID } : {};
  return { ...steps, ...sent, deliveredAt: T_DELIVERED, deliveredBy: STAFF_ID };
}

const prepared = (): OrderOptions => ({
  ...{ deliveryStatus: 'PREPARED', preparedAt: T_PREPARED, preparedBy: STAFF_ID },
});

interface Over {
  from?: string | null;
  at?: Date | string | null;
  onlyPaid?: boolean;
  by?: string;
}

function stepBack(world: World, over: Over = {}) {
  const { from = 'DELIVERED', at = T_DELIVERED, onlyPaid = false, by = STAFF_ID } = over;
  const text = at instanceof Date ? at.toISOString() : at;
  return world.useCase.execute({ orderId: ORDER_ID, from, at: text, by, onlyPaid });
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function backCases(): void {
  it('OD «Back from each step»: el recojo vuelve dos veces y el de domicilio, una', async () => {
    const world = setup();
    seed(world, 'PAID', delivered());

    await stepBack(world);
    const { order } = await stepBack(world, { from: 'PREPARED', at: T_PREPARED });

    expect(order).toMatchObject({ deliveryStatus: 'PENDING', preparedAt: null, deliveredAt: null });
    const road = setup();
    seed(road, 'PAID', delivered(true));
    const back = await stepBack(road);
    expect(back.order).toMatchObject({ deliveryStatus: 'SENT', sentAt: T_SENT, deliveredAt: null });
  });

  it('OD «Order delivered before this change»: sin `sentAt` vuelve a PREPARED y pierde el seguimiento', async () => {
    const world = setup();
    seed(world, 'PAID', { ...delivered(), ...ROAD, tracking: 'TB-88123' });

    const { order } = await stepBack(world);

    expect(order.deliveryStatus).toBe('PREPARED');
    expect((await stored(world)).tracking).toBeNull();
  });
}

function repeatCases(): void {
  it('OD «Repeated»: la misma petición dos veces da 200 y el historial tiene una sola vuelta', async () => {
    const world = setup();
    seed(world, 'PAID', prepared());

    await stepBack(world, { from: 'PREPARED', at: T_PREPARED });
    const again = await stepBack(world, { from: 'PREPARED', at: T_PREPARED });

    expect(again.order.deliveryStatus).toBe('PENDING');
    expect(world.store.deliveryLog.filter((entry) => entry.kind === 'STEP_BACK')).toHaveLength(1);
  });

  it('OD «Retry after someone redid the step»: la hora vieja da conflicto y queda la de Luis', async () => {
    const world = setup();
    seed(world, 'PAID', prepared());
    await stepBack(world, { from: 'PREPARED', at: T_PREPARED });
    seed(world, 'PAID', { ...prepared(), preparedAt: BASE_TIME, preparedBy: OTHER_ID });

    await expect(stepBack(world, { from: 'PREPARED', at: T_PREPARED })).rejects.toBeInstanceOf(
      OrderTransitionConflictError
    );
    expect((await stored(world)).preparedAt).toEqual(BASE_TIME);
  });
}

function conflictCases(): void {
  it('OD «Someone moved it meanwhile»: SENT con `from` PREPARED da conflicto y sigue SENT', async () => {
    const world = setup();
    const road = { deliveryStatus: 'SENT' as const, sentAt: T_SENT, sentBy: OTHER_ID };
    seed(world, 'PAID', { ...ROAD, ...prepared(), ...road });

    await expect(stepBack(world, { from: 'PREPARED', at: T_PREPARED })).rejects.toBeInstanceOf(
      OrderTransitionConflictError
    );
    expect((await stored(world)).deliveryStatus).toBe('SENT');
  });

  it('un pedido que no está PAID da conflicto', async () => {
    const world = setup();
    seed(world, 'RESERVED');

    await expect(stepBack(world)).rejects.toBeInstanceOf(OrderTransitionConflictError);
  });
}

// Una devolución `PAIRS` del único par, abierta después de la entrega; `VOID` si ya se quitó.
const pairBack = (status: 'DUE' | 'VOID' = 'DUE') =>
  refundOf({
    ...{ kind: 'PAIRS', status, amountCents: 10000, note: null, afterDelivery: true },
    lines: [{ lineNo: 1, units: 1, restock: false }],
  });

function refundCases(): void {
  it('OD «Delivered with a returned pair»: 409 ORDER_REFUND_CONFLICT y sigue DELIVERED', async () => {
    const world = setup();
    const before = seed(world, 'PAID', { ...delivered(), refunds: [pairBack()] });

    await expect(stepBack(world)).rejects.toBeInstanceOf(OrderRefundConflictError);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('OD «Delivered with a returned pair»: con la devolución quitada, vuelve un paso', async () => {
    const world = setup();
    seed(world, 'PAID', { ...delivered(), refunds: [pairBack('VOID')] });

    const { order } = await stepBack(world);

    expect(order.deliveryStatus).toBe('PREPARED');
  });
}

function validationCases(): void {
  it('OD «Closed with a return»: `from` RETURNED o desconocido da 422 en from y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID', delivered());

    for (const from of ['RETURNED', 'PENDING', null]) {
      expect(await fieldsOf(stepBack(world, { from }))).toEqual(['from']);
    }
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('una hora ausente o sin desfase da 422 en at, y las dos faltas salen juntas', async () => {
    const world = setup();
    seed(world, 'PAID', delivered());

    for (const at of [null, '2026-12-02T09:45:00', 'ayer', '']) {
      expect(await fieldsOf(stepBack(world, { at }))).toEqual(['at']);
    }
    expect(await fieldsOf(stepBack(world, { from: null, at: null }))).toEqual(['from', 'at']);
  });
}

function notFoundCases(): void {
  it('con onlyPaid y un pedido RESERVED da OrderNotFoundError, antes que el 422', async () => {
    const world = setup();
    seed(world, 'RESERVED');

    await expect(stepBack(world, { onlyPaid: true, from: null })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
  });

  it('un id que no es uuid da OrderNotFoundError sin llamar al repositorio', async () => {
    const world = setup();
    const modify = vi.spyOn(world.orders, 'modify');
    const command = { orderId: 'abc', from: 'PREPARED', at: null, by: STAFF_ID, onlyPaid: false };

    await expect(world.useCase.execute(command)).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(modify).not.toHaveBeenCalled();
  });
}

describe('StepBackDeliveryUseCase', () => {
  backCases();
  repeatCases();
  conflictCases();
  refundCases();
  validationCases();
  notFoundCases();
});

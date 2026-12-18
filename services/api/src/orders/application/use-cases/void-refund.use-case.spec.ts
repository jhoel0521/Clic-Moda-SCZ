import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderRefund } from '../../domain/entities/order-refund.js';
import {
  OrderRefundConflictError,
  OrderRefundNotFoundError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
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
import type { VoidRefundCommand } from '../dtos/refund.dtos.js';
import { VoidRefundUseCase } from './void-refund.use-case.js';

const KEY = '55555555-5555-4555-8555-555555555555';
const OTHER_ID = '44444444-4444-4444-8444-444444444444';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new VoidRefundUseCase(orders, reservations, clock);
  return { store, orders, useCase };
}
type World = ReturnType<typeof setup>;

// Un pedido de dos pares con la devolución 1; `options` cambia el pedido.
function seed(world: World, refund: Partial<OrderRefund> = {}, options: OrderOptions = {}): Order {
  const refunds = [refundOf(refund)];
  const order = orderIn('PAID', ['SOLD', 'SOLD'], { paid: true, refunds, ...options });
  world.store.orders.set(order.id, order);
  return order;
}

const voidIt = (world: World, over: Partial<VoidRefundCommand> = {}) =>
  world.useCase.execute({
    ...{ orderId: ORDER_ID, no: '1', by: STAFF_ID, note: 'El pago era de otro pedido', key: KEY },
    ...over,
  });

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const pairOut: Partial<OrderRefund> = {
  kind: 'PAIRS',
  note: null,
  lines: [{ lineNo: 2, units: 1, restock: false }],
};

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function voidCases(): void {
  it('OR «The money never arrived»: queda VOID con la nota, la persona y la hora', async () => {
    const world = setup();
    seed(world, {}, { deliveryStatus: 'RETURNED', returnedAt: BASE_TIME });

    const { order, dispatch } = await voidIt(world);

    expect(order.deliveryStatus).toBe('RETURNED');
    expect(dispatch.refunds[0]).toMatchObject({ status: 'VOID', voidedBy: STAFF_ID });
    expect(dispatch.refunds[0]).toMatchObject({ voidNote: 'El pago era de otro pedido' });
  });

  it('OR «The missing pair appeared»: la PAIRS quitada devuelve el pedido PREPARED a PENDING', async () => {
    const world = setup();
    const packed = { deliveryStatus: 'PREPARED' as const, preparedAt: BASE_TIME };
    seed(world, pairOut, { ...packed, preparedBy: STAFF_ID });

    const { order } = await voidIt(world);

    expect(order).toMatchObject({ deliveryStatus: 'PENDING', preparedAt: null });
  });
}

function conflictCases(): void {
  it('OR «Already given back»: una DONE da ORDER_REFUND_CONFLICT', async () => {
    const world = setup();
    const done = { status: 'DONE' as const, returnedCents: 10000, method: 'QR' as const };
    seed(world, { ...done, doneAt: BASE_TIME, doneBy: OTHER_ID, lastKey: randomUUID() });

    await expect(voidIt(world)).rejects.toBeInstanceOf(OrderRefundConflictError);
  });

  it('OR «Removal retried after a correction»: su propia key en una DUE da ORDER_REFUND_CONFLICT', async () => {
    const world = setup();
    seed(world, { lastKey: KEY });

    await expect(voidIt(world)).rejects.toBeInstanceOf(OrderRefundConflictError);
    expect((await stored(world)).refunds[0]?.status).toBe('DUE');
  });

  it('OR «The order left without it»: la PAIRS de un pedido SENT da ORDER_TRANSITION_CONFLICT', async () => {
    const world = setup();
    const road = { deliveryStatus: 'SENT' as const, deliveryAddress: 'Calle Sucre 123' };
    seed(world, pairOut, road);

    await expect(voidIt(world)).rejects.toBeInstanceOf(OrderTransitionConflictError);
    expect((await stored(world)).refunds[0]?.status).toBe('DUE');
  });
}

function repeatCases(): void {
  it('ya quitada, la misma petición da 200 sin otra anotación', async () => {
    const world = setup();
    seed(world);

    await voidIt(world);
    await voidIt(world);

    const voids = world.store.deliveryLog.filter((entry) => entry.kind === 'REFUND_VOID');
    expect(voids).toHaveLength(1);
  });
}

function invalidCases(): void {
  it('OR «Without a reason»: sin nota da 422 en note y sigue DUE', async () => {
    const world = setup();
    seed(world);

    for (const note of [null, '   ', 'a'.repeat(301)]) {
      expect(await fieldsOf(voidIt(world, { note }))).toEqual(['note']);
    }
    expect((await stored(world)).refunds[0]?.status).toBe('DUE');
  });

  it('una key que no es uuid da 422 en key, junto con la nota que falta', async () => {
    const world = setup();
    seed(world);

    expect(await fieldsOf(voidIt(world, { key: 'clave' }))).toEqual(['key']);
    expect(await fieldsOf(voidIt(world, { key: null, note: null }))).toEqual(['key', 'note']);
  });

  it('un número que no existe da ORDER_REFUND_NOT_FOUND', async () => {
    const world = setup();
    seed(world);

    const missing = voidIt(world, { no: '7', key: null });

    await expect(missing).rejects.toBeInstanceOf(OrderRefundNotFoundError);
  });
}

describe('VoidRefundUseCase', () => {
  voidCases();
  conflictCases();
  repeatCases();
  invalidCases();
});

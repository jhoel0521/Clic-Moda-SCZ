import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderRefund } from '../../domain/entities/order-refund.js';
import {
  OrderNotFoundError,
  OrderRefundConflictError,
  OrderRefundNotFoundError,
} from '../../domain/errors/order.errors.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { BASE_TIME, ORDER_ID, orderIn, refundOf, STAFF_ID } from '../../testing/order-builders.js';
import type { SettleRefundCommand } from '../dtos/refund.dtos.js';
import { SettleRefundUseCase } from './settle-refund.use-case.js';

const KEY = '55555555-5555-4555-8555-555555555555';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new SettleRefundUseCase(orders, reservations, clock);
  return { store, orders, clock, useCase };
}
type World = ReturnType<typeof setup>;

// Un pedido `PAID` entregado con la devolución 1 de Bs 280,00 por devolver.
function seed(world: World, refund: Partial<OrderRefund> = {}): Order {
  const delivered = { deliveryStatus: 'DELIVERED' as const, deliveredAt: BASE_TIME };
  const refunds = [refundOf({ amountCents: 28000, ...refund })];
  const order = orderIn('PAID', [{ status: 'SOLD', priceCents: 28000 }], { ...delivered, refunds });
  world.store.orders.set(order.id, order);
  return order;
}

const settle = (world: World, over: Partial<SettleRefundCommand> = {}) =>
  world.useCase.execute({
    ...{ orderId: ORDER_ID, no: '1', by: STAFF_ID, amountCents: 28000, method: 'QR' },
    ...{ note: null, key: KEY, ...over },
  });

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const doneLog = (world: World) =>
  world.store.deliveryLog.filter((entry) => entry.kind === 'REFUND_DONE');

async function issuesOf(promise: Promise<unknown>) {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues;
}
const fieldsOf = async (promise: Promise<unknown>) =>
  (await issuesOf(promise)).map((issue) => issue.field);

function settleCases(): void {
  it('OR «Whole amount by QR»: queda DONE con lo devuelto, el medio, la persona y la hora', async () => {
    const world = setup();
    seed(world);

    const { order, dispatch } = await settle(world);

    expect(order).toMatchObject({ status: 'PAID', deliveryStatus: 'DELIVERED' });
    expect(dispatch.refunds[0]).toMatchObject({ status: 'DONE', returnedCents: 28000 });
    expect(dispatch.refunds[0]).toMatchObject({
      method: 'QR',
      doneBy: STAFF_ID,
      doneAt: BASE_TIME,
    });
  });

  it('OR «She had paid less»: 25000 con la nota queda DONE', async () => {
    const world = setup();
    seed(world);

    const note = 'Pagó 250 por la rebaja';
    const { dispatch } = await settle(world, { amountCents: 25000, note });

    expect(dispatch.refunds[0]).toMatchObject({ returnedCents: 25000, doneNote: note });
  });
}

function keyCases(): void {
  it('OR «Retry by the same person»: la misma key da 200 y un solo registro', async () => {
    const world = setup();
    seed(world);

    await settle(world);
    const again = await settle(world);

    expect(again.dispatch.refunds[0]?.status).toBe('DONE');
    expect(doneLog(world)).toHaveLength(1);
  });

  it('OR «Same account on two phones»: otra key da ORDER_REFUND_CONFLICT', async () => {
    const world = setup();
    seed(world);
    await settle(world);

    await expect(settle(world, { key: randomUUID() })).rejects.toBeInstanceOf(
      OrderRefundConflictError
    );
    expect(doneLog(world)).toHaveLength(1);
  });
}

function removedKeyCases(): void {
  it('OR «Already removed»: una VOID da ORDER_REFUND_CONFLICT y sigue VOID', async () => {
    const world = setup();
    const voided = { voidNote: 'No era de ella', voidedAt: BASE_TIME, voidedBy: STAFF_ID };
    seed(world, { status: 'VOID', ...voided, lastKey: randomUUID() });

    await expect(settle(world)).rejects.toBeInstanceOf(OrderRefundConflictError);
    expect((await stored(world)).refunds[0]?.status).toBe('VOID');
  });
}

function invalidCases(): void {
  it('OR «More than due»: 30000 de 28000 da 422 en amountCents y sigue DUE', async () => {
    const world = setup();
    seed(world);

    const issues = await issuesOf(settle(world, { amountCents: 30000 }));

    expect(issues).toEqual([
      { field: 'amountCents', message: 'Escribe un monto entre Bs 0,01 y lo que se debe.' },
    ]);
    expect((await stored(world)).refunds[0]?.status).toBe('DUE');
  });

  it('OR «Less without a reason»: 25000 sin nota da 422 en note', async () => {
    const world = setup();
    seed(world);

    const issues = await issuesOf(settle(world, { amountCents: 25000 }));

    expect(issues).toEqual([{ field: 'note', message: 'Escribe por qué, en 300 letras o menos.' }]);
  });
}

function invalidShapeCases(): void {
  it('todo lo que falta sale en un solo 422, y un monto con decimales es inválido', async () => {
    const world = setup();
    seed(world);
    const empty = { amountCents: null, method: null, key: null };

    expect(await fieldsOf(settle(world, empty))).toEqual(['key', 'amountCents', 'method']);
    expect(await fieldsOf(settle(world, { amountCents: 2500.5, note: 'Primera parte' }))).toEqual([
      'amountCents',
    ]);
    expect(await fieldsOf(settle(world, { method: 'CHEQUE' }))).toEqual(['method']);
  });

  it('una key que no es uuid da 422 en key, con su texto', async () => {
    const world = setup();
    seed(world);

    const issues = await issuesOf(settle(world, { key: 'clave-1' }));

    expect(issues).toEqual([{ field: 'key', message: 'Recarga la página y prueba otra vez.' }]);
  });
}

function notFoundCases(): void {
  it('un número que no existe o que no es un entero de 1 o más da ORDER_REFUND_NOT_FOUND', async () => {
    const world = setup();
    seed(world);

    for (const no of ['2', '0', 'abc', '1.5', '-1', '']) {
      const missing = settle(world, { no, key: 'clave-1' });
      await expect(missing).rejects.toBeInstanceOf(OrderRefundNotFoundError);
    }
  });

  it('el pedido se busca primero: un id que no existe da ORDER_NOT_FOUND con cualquier número', async () => {
    const world = setup();
    seed(world);

    const missing = settle(world, { orderId: randomUUID(), no: 'abc' });

    await expect(missing).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it('un id que no es uuid da ORDER_NOT_FOUND sin llamar al repositorio', async () => {
    const world = setup();
    const modify = vi.spyOn(world.orders, 'modify');

    await expect(settle(world, { orderId: 'abc' })).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(modify).not.toHaveBeenCalled();
  });
}

describe('SettleRefundUseCase', () => {
  settleCases();
  keyCases();
  removedKeyCases();
  invalidCases();
  invalidShapeCases();
  notFoundCases();
});

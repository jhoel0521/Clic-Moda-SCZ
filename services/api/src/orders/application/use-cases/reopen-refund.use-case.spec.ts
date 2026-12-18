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
import {
  at,
  BASE_TIME,
  ORDER_ID,
  orderIn,
  refundOf,
  STAFF_ID,
} from '../../testing/order-builders.js';
import type { ReopenRefundCommand } from '../dtos/refund.dtos.js';
import { ReopenRefundUseCase } from './reopen-refund.use-case.js';

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const KEY = '55555555-5555-4555-8555-555555555555';
const DONE_AT = at(-60);

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new ReopenRefundUseCase(orders, reservations, clock);
  return { store, orders, useCase };
}
type World = ReturnType<typeof setup>;

// La devolución 1, registrada por `CASH` a `DONE_AT` por Atención.
const done = (over: Partial<OrderRefund> = {}): Partial<OrderRefund> => ({
  ...{ status: 'DONE', returnedCents: 10000, method: 'CASH', doneAt: DONE_AT, doneBy: STAFF_ID },
  ...{ lastKey: KEY, ...over },
});

function seed(world: World, refund: Partial<OrderRefund>): Order {
  const order = orderIn('PAID', ['SOLD'], { paid: true, refunds: [refundOf(refund)] });
  world.store.orders.set(order.id, order);
  return order;
}

const reopen = (world: World, over: Partial<ReopenRefundCommand> = {}) =>
  world.useCase.execute({
    ...{ orderId: ORDER_ID, no: '1', by: STAFF_ID, at: DONE_AT.toISOString(), ...over },
  });

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const backLog = (world: World) =>
  world.store.deliveryLog.filter((entry) => entry.kind === 'REFUND_BACK');

function reopenCases(): void {
  it('OR «Wrong method»: vuelve a DUE sin lo registrado y conserva su key', async () => {
    const world = setup();
    seed(world, done());

    const { dispatch } = await reopen(world);

    expect(dispatch.refunds[0]).toMatchObject({ status: 'DUE', method: null, doneAt: null });
    expect((await stored(world)).refunds[0]?.lastKey).toBe(KEY);
    expect(backLog(world)).toHaveLength(1);
  });

  it('OR «Already due»: la misma petición dos veces da 200 y una sola corrección', async () => {
    const world = setup();
    seed(world, done());

    await reopen(world);
    const again = await reopen(world);

    expect(again.dispatch.refunds[0]?.status).toBe('DUE');
    expect(backLog(world)).toHaveLength(1);
  });

  it('OR «Removed by mistake»: una UNUSED quitada vuelve a DUE con la hora de la quita', async () => {
    const world = setup();
    const voided = { voidNote: 'No era de ella', voidedAt: DONE_AT, voidedBy: STAFF_ID };
    seed(world, { kind: 'UNUSED', note: null, status: 'VOID', ...voided, lastKey: KEY });

    const { dispatch } = await reopen(world);

    expect(dispatch.refunds[0]).toMatchObject({ status: 'DUE', voidNote: null });
  });
}

function conflictCases(): void {
  it('OR «Late correction»: la hora de un registro ya rehecho da ORDER_REFUND_CONFLICT', async () => {
    const world = setup();
    seed(world, done({ method: 'QR', doneAt: BASE_TIME, doneBy: OTHER_ID }));

    await expect(reopen(world)).rejects.toBeInstanceOf(OrderRefundConflictError);
    expect((await stored(world)).refunds[0]).toMatchObject({ status: 'DONE', doneBy: OTHER_ID });
  });

  it('OR «Removed pair refund»: una PAIRS quitada no vuelve', async () => {
    const world = setup();
    const voided = { voidNote: 'Apareció', voidedAt: DONE_AT, voidedBy: STAFF_ID, lastKey: KEY };
    const lines = [{ lineNo: 1, units: 1, restock: false }];
    seed(world, { kind: 'PAIRS', note: null, status: 'VOID', lines, ...voided });

    await expect(reopen(world)).rejects.toBeInstanceOf(OrderRefundConflictError);
  });
}

function shapeCases(): void {
  it('una hora sin desfase, ausente o que no es hora da 422 en at, con su texto', async () => {
    const world = setup();
    seed(world, done());

    for (const text of ['2026-12-02T09:59:00', null, 'ayer']) {
      const error = await reopen(world, { at: text }).catch((caught) => caught);
      expect(error).toBeInstanceOf(FieldValidationError);
      const { issues } = error as FieldValidationError;
      expect(issues).toEqual([{ field: 'at', message: 'Recarga la página y prueba otra vez.' }]);
    }
    expect((await stored(world)).refunds[0]?.status).toBe('DONE');
  });

  it('una devolución ya DUE da 200 sin cambios aunque at no sea una hora (D2: sin mirar at)', async () => {
    const world = setup();
    seed(world, {});

    for (const text of ['ayer', null]) {
      const { dispatch } = await reopen(world, { at: text });
      expect(dispatch.refunds[0]?.status).toBe('DUE');
    }
    expect(backLog(world)).toEqual([]);
  });
}

function notFoundCases(): void {
  it('un número que no existe da ORDER_REFUND_NOT_FOUND antes que el 422 de at; el pedido, antes', async () => {
    const world = setup();
    seed(world, done());

    for (const no of ['2', 'x']) {
      const missing = reopen(world, { no, at: null });
      await expect(missing).rejects.toBeInstanceOf(OrderRefundNotFoundError);
    }
    const unknown = reopen(world, { orderId: randomUUID(), no: 'x' });
    await expect(unknown).rejects.toBeInstanceOf(OrderNotFoundError);
  });
}

describe('ReopenRefundUseCase', () => {
  reopenCases();
  conflictCases();
  shapeCases();
  notFoundCases();
});

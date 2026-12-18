import { randomUUID } from 'node:crypto';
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
  STAFF_ID,
  type OrderOptions,
} from '../../testing/order-builders.js';
import type { OpenRefundCommand } from '../dtos/refund.dtos.js';
import { OpenRefundUseCase } from './open-refund.use-case.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new OpenRefundUseCase(orders, reservations, clock);
  return { store, orders, useCase };
}
type World = ReturnType<typeof setup>;

// Un pedido de dos pares por preparar: la línea 1 de Bs 280,00 y la 2 de Bs 200,00.
function seed(world: World, status: OrderStatus = 'PAID', options: OrderOptions = {}): Order {
  const lines = [28000, 20000].map((priceCents) => ({ status: 'SOLD' as const, priceCents }));
  const order = orderIn(status, lines, { deliveryMode: 'PICKUP', paid: true, ...options });
  world.store.orders.set(order.id, order);
  return order;
}

const open = (world: World, over: Partial<OpenRefundCommand> = {}) =>
  world.useCase.execute({ orderId: ORDER_ID, by: STAFF_ID, no: 1, kind: 'EXTRA', ...over });

const extra = { kind: 'EXTRA', amountCents: 28000, note: 'Pagó dos veces' } as const;
const pair = (lineNo: number, units = 1) => ({ lineNo, units, restock: false });
const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;

async function issuesOf(promise: Promise<unknown>) {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues;
}
const fieldsOf = async (promise: Promise<unknown>) =>
  (await issuesOf(promise)).map((issue) => issue.field);

function openCases(): void {
  it('OR «Paid two, one goes out»: aparta la línea 2 y responde con la devolución', async () => {
    const world = setup();
    seed(world);

    const { order, dispatch } = await open(world, { kind: 'PAIRS', lines: [pair(2)] });

    expect(order).toMatchObject({ status: 'PAID', deliveryStatus: 'PENDING' });
    expect(dispatch.refunds).toEqual([
      expect.objectContaining({ no: 1, kind: 'PAIRS', status: 'DUE', amountCents: 20000 }),
    ]);
    expect(dispatch.refunds[0]?.lines).toEqual([{ lineNo: 2, units: 1, restock: false }]);
  });

  it('OR «Paid twice»: EXTRA de 28000 con su nota', async () => {
    const world = setup();
    seed(world);

    const { dispatch } = await open(world, extra);

    expect(dispatch.refunds[0]).toMatchObject({ kind: 'EXTRA', note: 'Pagó dos veces' });
    expect(dispatch.refunds[0]).not.toHaveProperty('lastKey');
  });
}

function repeatCases(): void {
  it('OR «The answer was lost»: la misma petición dos veces deja una sola', async () => {
    const world = setup();
    seed(world);

    await open(world, extra);
    const again = await open(world, extra);

    expect(again.dispatch.refunds).toHaveLength(1);
    expect((await stored(world)).refunds).toHaveLength(1);
  });

  it('OR «Two people at once»: el mismo número con otra persona da ORDER_REFUND_CONFLICT', async () => {
    const world = setup();
    seed(world);
    await open(world, extra);

    const other = open(world, { ...extra, by: randomUUID() });

    await expect(other).rejects.toBeInstanceOf(OrderRefundConflictError);
    expect((await stored(world)).refunds).toHaveLength(1);
  });
}

function conflictCases(): void {
  it('OR «On the road»: apartar un par de un pedido SENT da ORDER_TRANSITION_CONFLICT', async () => {
    const world = setup();
    const road = { deliveryMode: 'DELIVERY' as const, deliveryStatus: 'SENT' as const };
    const before = seed(world, 'PAID', { ...road, deliveryAddress: 'Calle Sucre 123' });

    const opened = open(world, { kind: 'PAIRS', lines: [pair(1)] });

    await expect(opened).rejects.toBeInstanceOf(OrderTransitionConflictError);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('OR «Not paid yet»: un pedido RESERVED da ORDER_TRANSITION_CONFLICT', async () => {
    const world = setup();
    seed(world, 'RESERVED', { paid: false });

    await expect(open(world, extra)).rejects.toBeInstanceOf(OrderTransitionConflictError);
  });
}

function missingCases(): void {
  it('OR «Missing data»: EXTRA sin nota y con monto 0 da 422 en note y amountCents, juntos', async () => {
    const world = setup();
    const before = seed(world);

    const issues = await issuesOf(open(world, { kind: 'EXTRA', amountCents: 0, note: null }));

    expect(issues).toEqual([
      { field: 'amountCents', message: 'Escribe un monto entre Bs 0,01 y Bs 20.000,00.' },
      { field: 'note', message: 'Escribe por qué, en 300 letras o menos.' },
    ]);
    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
  });

  it('un monto con decimales o de más de Bs 20.000,00 da 422 en amountCents', async () => {
    const world = setup();
    seed(world);

    for (const amountCents of [1500.5, 2_000_001, null]) {
      expect(await fieldsOf(open(world, { ...extra, amountCents }))).toEqual(['amountCents']);
    }
  });
}

function pairsCases(): void {
  it('OR «Invalid pairs»: vacía, inexistente, repetida o con 0 unidades da 422 en lines', async () => {
    const world = setup();
    seed(world);
    const cases = [[], [pair(3)], [pair(1), pair(1)], [pair(1, 0)], null, [{ lineNo: 1 }]];

    for (const lines of cases) {
      const issues = await issuesOf(open(world, { kind: 'PAIRS', lines }));
      expect(issues).toEqual([{ field: 'lines', message: 'Elige pares que sigan en el pedido.' }]);
    }
    expect((await stored(world)).refunds).toEqual([]);
  });

  it('OR «Nothing left to send»: los dos pares de un pedido por preparar dan 422 en lines', async () => {
    const world = setup();
    seed(world);

    const lines = [pair(1), pair(2)];

    expect(await fieldsOf(open(world, { kind: 'PAIRS', lines }))).toEqual(['lines']);
  });
}

function shapeCases(): void {
  it('kind RETURN o UNUSED, o sin kind, da 422 en kind', async () => {
    const world = setup();
    seed(world);

    for (const kind of ['RETURN', 'UNUSED', null, 'pairs']) {
      const issues = await issuesOf(open(world, { ...extra, kind }));
      expect(issues).toEqual([{ field: 'kind', message: 'Elige un motivo.' }]);
    }
  });

  it('un no que no es un entero de 1 o más da 422 en no, con lo demás que no vale en el mismo 422', async () => {
    const world = setup();
    seed(world);

    for (const no of [0, -1, 1.5, null]) {
      const issues = await issuesOf(open(world, { ...extra, no }));
      expect(issues).toEqual([{ field: 'no', message: 'Recarga la página y prueba otra vez.' }]);
    }
    const all = open(world, { kind: 'EXTRA', no: 0, amountCents: 0, note: '' });
    expect(await fieldsOf(all)).toEqual(['no', 'amountCents', 'note']);
  });
}

function notFoundCases(): void {
  it('un pedido que no existe da ORDER_NOT_FOUND, aunque el cuerpo no valga', async () => {
    const world = setup();
    const missing = open(world, { orderId: randomUUID(), kind: 'RETURN', no: 0 });

    await expect(missing).rejects.toBeInstanceOf(OrderNotFoundError);
  });

  it('un id que no es uuid da ORDER_NOT_FOUND sin llamar al repositorio', async () => {
    const world = setup();
    const modify = vi.spyOn(world.orders, 'modify');

    await expect(open(world, { orderId: 'abc' })).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(modify).not.toHaveBeenCalled();
  });
}

describe('OpenRefundUseCase', () => {
  openCases();
  repeatCases();
  conflictCases();
  missingCases();
  pairsCases();
  shapeCases();
  notFoundCases();
});

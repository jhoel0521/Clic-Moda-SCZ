import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import {
  BASE_TIME,
  ORDER_ID,
  orderIn,
  resOf,
  snap,
  typesOf,
  type LineSpec,
  type OrderOptions,
} from '../../testing/order-builders.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { ReconcileOrderUseCase } from './reconcile-order.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const useCase = new ReconcileOrderUseCase(orders, reservations, clock, SETTINGS);
  return { store, orders, clock, reservations, useCase };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus, lines: LineSpec[], options: OrderOptions = {}) {
  const order = orderIn(status, lines, options);
  world.store.orders.set(order.id, order);
  return order;
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const published = (world: World): ({ type: string } & Record<string, unknown>)[] =>
  world.store.published.map((event) => ({ type: event.type, ...event.toPayload() }));
const notice = (reservationId: string | null = resOf(1)) => ({ orderId: ORDER_ID, reservationId });

function contentCases(): void {
  it('OL «The notice content is not used»: decide con el estado leído, no con el aviso', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'EXPIRED')]);
    const result = await world.useCase.execute(notice());

    expect(result?.order).toMatchObject({ status: 'EXPIRED', expireReason: 'TTL' });
    expect(result?.readError).toBeNull();
    expect((await stored(world)).status).toBe('EXPIRED');
  });

  it('OL «Repeated notice»: un solo order.reserved y statusSince no cambia', async () => {
    const world = setup();
    seed(world, 'RESERVING', ['ACTIVE', 'REQUESTED']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE'), snap(resOf(2), 2, 'ACTIVE')]);
    world.clock.advance(1000);
    await world.useCase.execute(notice(resOf(2)));
    const since = (await stored(world)).statusSince;
    world.clock.advance(1000);
    await world.useCase.execute(notice(resOf(2)));

    expect(typesOf(world.store.published)).toEqual(['order.reserved']);
    expect((await stored(world)).statusSince).toEqual(since);
  });
}

function attemptCases(): void {
  it('OL «Notice of a previous attempt»: sigue RESERVED, sin eventos ni cambio de hora', async () => {
    const world = setup();
    const line = { status: 'ACTIVE' as const, reservationId: 'res-1-b' };
    const before = seed(world, 'RESERVED', [line], { attempt: 2, paid: true });
    const rows = [snap(resOf(1), 1, 'EXPIRED'), snap('res-1-b', 1, 'ACTIVE')];
    world.reservations.set(ORDER_ID, rows);
    world.clock.advance(1000);
    await world.useCase.execute(notice(resOf(1)));

    const after = await stored(world);
    expect([after.status, after.attempt]).toEqual(['RESERVED', 2]);
    expect(world.store.published).toEqual([]);
    expect([after.statusSince, after.updatedAt]).toEqual([before.statusSince, before.updatedAt]);
  });
}

function lookupCases(): void {
  it('OL «Notice without a holder»: encuentra el pedido por la reserva y queda RESERVED', async () => {
    const world = setup();
    seed(world, 'RESERVING', ['REQUESTED']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    const result = await world.useCase.execute({ orderId: null, reservationId: resOf(1) });

    expect(result?.order).toMatchObject({ id: ORDER_ID, status: 'RESERVED' });
    expect(world.reservations.reads).toEqual([ORDER_ID]);
  });

  it('OL «Notice without an order»: sin pedido devuelve null y no lee reservas', async () => {
    const world = setup();
    seed(world, 'RESERVING', ['REQUESTED']);
    const unknown = { orderId: randomUUID(), reservationId: randomUUID() };
    const notUuid = { orderId: 'no-es-uuid', reservationId: randomUUID() };

    expect(await world.useCase.execute(unknown)).toBeNull();
    expect(await world.useCase.execute(notUuid)).toBeNull();
    expect(world.reservations.reads).toEqual([]);
    expect((await stored(world)).status).toBe('RESERVING');
  });
}

function holderCases(): void {
  it('un holderRef que no es uuid busca solo por la reserva', async () => {
    const world = setup();
    seed(world, 'RESERVING', ['REQUESTED']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    const result = await world.useCase.execute({ orderId: 'x', reservationId: resOf(1) });

    expect(result?.order.status).toBe('RESERVED');
  });
}

function readCases(): void {
  it('OL «Row of an unknown line»: la fila de la línea 7 se ignora y se devuelve', async () => {
    const world = setup();
    seed(world, 'RESERVING', ['REQUESTED']);
    const stray = snap('res-7', 7, 'ACTIVE');
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE'), stray]);
    const result = await world.useCase.execute(notice());

    expect(result?.ignored).toEqual([stray]);
    expect((await stored(world)).lines.map((line) => line.status)).toEqual(['ACTIVE']);
  });

  it('OL «Read error on an overdue reserving order»: vence por plazo y devuelve el error', async () => {
    const world = setup();
    seed(world, 'RESERVING', ['REQUESTED', 'ACTIVE']);
    world.reservations.failFor(ORDER_ID);
    world.clock.advance(120_000);
    const result = await world.useCase.execute(notice());

    expect(result?.readError).toBeInstanceOf(Error);
    expect(result?.order).toMatchObject({ status: 'EXPIRED', expireReason: 'RESERVING_TIMEOUT' });
    const expired = published(world).find((event) => event.type === 'order.expired');
    const released = (expired?.release as { reservationId: string }[]).map((r) => r.reservationId);
    expect(released.sort()).toEqual([resOf(1), resOf(2)]);
  });
}

describe('ReconcileOrderUseCase', () => {
  contentCases();
  attemptCases();
  lookupCases();
  holderCases();
  readCases();
});

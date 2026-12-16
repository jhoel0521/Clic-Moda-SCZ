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

function holdCasesA(): void {
  it('un RESERVED con el pago anotado congela sus reservas ACTIVE, una vez', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE', 'ACTIVE'], { paid: true });
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE'), snap(resOf(2), 2, 'ACTIVE')]);
    await world.useCase.execute(notice());
    await world.useCase.execute(notice());

    expect(world.reservations.freezes.map((call) => call.items)).toEqual([[resOf(1), resOf(2)]]);
    const rows = await world.reservations.listByHolder(ORDER_ID);
    expect(rows.map((row) => [row.status, row.frozenUntil])).toEqual([
      ['FROZEN', null],
      ['FROZEN', null],
    ]);
    expect((await stored(world)).status).toBe('RESERVED');
  });
}

function holdCasesB(): void {
  it('si el congelamiento devuelve false, el resultado es el mismo pedido y sin error', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE'], { paid: true });
    const overdue = new Date(BASE_TIME.getTime() - 1000);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE', { expiresAt: overdue })]);
    const result = await world.useCase.execute(notice());

    expect(world.reservations.freezes).toHaveLength(1);
    expect(result?.order).toMatchObject({ status: 'RESERVED', attentionReason: null });
    expect(result?.order.lines[0]?.reservationStatus).toBe('ACTIVE');
  });
}

function holdCasesC(): void {
  it('OL «Nothing to hold»: sin pago anotado, o con todo vendido, no congela nada', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    await world.useCase.execute(notice());
    seed(world, 'RESERVED', ['ACTIVE'], { paid: true });
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'SOLD')]);
    await world.useCase.execute(notice());

    expect(world.reservations.freezes).toEqual([]);
  });
}

function holdCases(): void {
  holdCasesA();
  holdCasesB();
  holdCasesC();
}

function releaseCasesA(): void {
  it('un pedido CANCELLED que retiene una reserva la libera pasado el plazo', async () => {
    const world = setup();
    seed(world, 'CANCELLED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'FROZEN')]);
    world.clock.advance(120_000);
    await world.useCase.execute(notice());

    const ref = { reservationId: resOf(1), variantId: 'variant-1', units: 1 };
    expect(world.reservations.releases.map((call) => call.items)).toEqual([[ref]]);
    expect(world.reservations.freezes).toEqual([]);
  });
}

function releaseCasesB(): void {
  it('OL «A just closed order is left alone»: antes del plazo no pide ninguna liberación', async () => {
    const world = setup();
    seed(world, 'EXPIRED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    world.clock.advance(119_000);
    await world.useCase.execute(notice());

    expect(world.reservations.releases).toEqual([]);
  });
}

function releaseCasesC(): void {
  it('un pedido cerrado cuyas reservas ya cerraron no pide nada', async () => {
    const world = setup();
    seed(world, 'CANCELLED', ['RELEASED']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'RELEASED')]);
    world.clock.advance(600_000);
    await world.useCase.execute(notice());

    expect(world.reservations.releases).toEqual([]);
  });
}

function releaseCases(): void {
  releaseCasesA();
  releaseCasesB();
  releaseCasesC();
}

describe('ReconcileOrderUseCase', () => {
  holdCases();
  releaseCases();
  contentCases();
  attemptCases();
  lookupCases();
  holderCases();
  readCases();
});

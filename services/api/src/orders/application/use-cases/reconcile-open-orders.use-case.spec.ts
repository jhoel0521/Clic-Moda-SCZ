import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { SnapshotStatus } from '../../domain/reservation-snapshot.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import {
  at,
  BASE_TIME,
  orderIn,
  snap,
  typesOf,
  type LineSpec,
  type OrderOptions,
} from '../../testing/order-builders.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { ReconcileOpenOrdersUseCase } from './reconcile-open-orders.use-case.js';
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
  const reconcile = new ReconcileOrderUseCase(orders, reservations, clock, SETTINGS);
  const useCase = new ReconcileOpenOrdersUseCase(orders, reconcile);
  return { store, orders, clock, reservations, useCase };
}
type World = ReturnType<typeof setup>;

const reservationOf = (orderId: string, lineNo = 1): string => `${orderId}-${lineNo}`;

// Un pedido con id propio; sus reservas vigentes se llaman `<id>-<línea>`.
function seed(
  world: World,
  status: OrderStatus,
  lines: LineSpec[] = ['ACTIVE'],
  options: OrderOptions = {}
): string {
  const id = randomUUID();
  const specs = lines.map((spec, index) => ({
    ...(typeof spec === 'string' ? { status: spec } : spec),
    reservationId: reservationOf(id, index + 1),
  }));
  world.store.orders.set(id, orderIn(status, specs, { ...options, id }));
  return id;
}

// `n` pedidos con una reserva leída en `row` (o sin fila), ordenados por id.
function seedMany(world: World, status: OrderStatus, n: number, row?: SnapshotStatus): string[] {
  const ids = Array.from({ length: n }, () => seed(world, status));
  if (row) ids.forEach((id) => world.reservations.set(id, [snap(reservationOf(id), 1, row)]));
  return ids.sort();
}

const stored = async (world: World, id: string): Promise<Order> =>
  (await world.orders.findById(id))!;
const statusesOf = (world: World, ids: string[]) =>
  Promise.all(ids.map(async (id) => (await stored(world, id)).status));

function lostNoticeCases(): void {
  it('OL «Reservation command never answered»: a los 120 s vence con RESERVING_TIMEOUT', async () => {
    const world = setup();
    const id = seed(world, 'RESERVING', ['REQUESTED', 'REQUESTED'], { source: 'AGENT' });
    world.clock.advance(120_000);
    await world.useCase.execute(null);

    const after = await stored(world, id);
    expect([after.status, after.expireReason]).toEqual(['EXPIRED', 'RESERVING_TIMEOUT']);
    const expired = world.store.published.find((event) => event.type === 'order.expired');
    const payload = expired?.toPayload() as unknown as { release: { reservationId: string }[] };
    const released = payload.release.map((ref) => ref.reservationId).sort();
    expect(released).toEqual([reservationOf(id, 1), reservationOf(id, 2)].sort());
  });

  it('OL «Sales applied but the notice was lost»: las líneas quedan SOLD y el pedido PAID', async () => {
    const world = setup();
    const id = seed(world, 'CONFIRMING', ['ACTIVE'], { paid: true });
    world.reservations.set(id, [snap(reservationOf(id), 1, 'SOLD')]);
    const result = await world.useCase.execute(null);

    const after = await stored(world, id);
    expect([after.status, after.lines[0]?.status]).toEqual(['PAID', 'SOLD']);
    expect(typesOf(world.store.published)).toEqual(['order.paid']);
    expect(result).toMatchObject({ reconciled: 1, failed: [], readErrors: [], lastId: id });
  });
}

function waitingCasesA(): void {
  it('OL «Confirming with live reservations waits»: sigue CONFIRMING sin mover statusSince', async () => {
    const world = setup();
    const id = seed(world, 'CONFIRMING', ['ACTIVE'], { paid: true });
    world.reservations.set(id, [snap(reservationOf(id), 1, 'FROZEN', { frozenUntil: at(900) })]);
    world.clock.advance(100_000);
    await world.useCase.execute(null);

    const after = await stored(world, id);
    expect([after.status, after.statusSince, after.attentionReason]).toEqual([
      'CONFIRMING',
      BASE_TIME,
      null,
    ]);
    expect(world.store.published).toEqual([]);
  });
}

function waitingCasesB(): void {
  it('OL «Closed orders are not walked»: no lee los titulares de los cerrados', async () => {
    const world = setup();
    const ids = (['EXPIRED', 'CANCELLED', 'REJECTED'] as const).map((status) => {
      const id = seed(world, status, ['RELEASED']);
      world.reservations.set(id, [snap(reservationOf(id), 1, 'SOLD')]);
      return id;
    });
    const result = await world.useCase.execute(null);

    expect(world.reservations.reads).toEqual([]);
    expect(result).toMatchObject({ reconciled: 0, lastId: null });
    expect(await statusesOf(world, ids)).toEqual(['EXPIRED', 'CANCELLED', 'REJECTED']);
    expect(world.store.published).toEqual([]);
  });
}

function waitingCases(): void {
  waitingCasesA();
  waitingCasesB();
}

function heldCases(): void {
  it('OL «A closed order with a held line is walked»: lee las reservas del CANCELLED', async () => {
    const world = setup();
    const id = seed(world, 'CANCELLED', ['ACTIVE']);
    world.reservations.set(id, [snap(reservationOf(id), 1, 'FROZEN')]);
    await world.useCase.execute(null);

    expect(world.reservations.reads).toEqual([id]);
  });

  it('un CONFIRMING con SALE_NOT_APPLIED sigue en la lista y no cambia en la segunda pasada', async () => {
    const world = setup();
    const id = seed(world, 'CONFIRMING', ['ACTIVE'], { paid: true });
    world.reservations.set(id, [snap(reservationOf(id), 1, 'FROZEN', { saleFailed: true })]);
    await world.useCase.execute(null);
    const first = await stored(world, id);
    await world.useCase.execute(null);

    const second = await stored(world, id);
    expect([first.status, first.attentionReason]).toEqual(['CONFIRMING', 'SALE_NOT_APPLIED']);
    expect(second).toEqual(first);
    expect(typesOf(world.store.published)).toEqual(['order.attention_required']);
  });
}

function evenCases(): void {
  it('OL «At most 100 per pass, evenly»: 100, los 50 restantes y vuelve a empezar', async () => {
    const world = setup();
    const ids = seedMany(world, 'RESERVED', 150);
    const first = await world.useCase.execute(null);
    const second = await world.useCase.execute(first.lastId);
    const third = await world.useCase.execute(null);

    const reads = world.reservations.reads;
    expect(reads.slice(0, 100)).toEqual(ids.slice(0, 100));
    expect(reads.slice(100, 150)).toEqual(ids.slice(100));
    expect(reads[150]).toBe(ids[0]);
    expect([first.reconciled, second.reconciled, third.reconciled]).toEqual([100, 50, 100]);
    expect([first.lastId, second.lastId]).toEqual([ids[99], ids[149]]);
  });
}

function errorCases(): void {
  it('OL «An error does not stop the pass»: la lectura del segundo falla y los demás vencen', async () => {
    const world = setup();
    const ids = seedMany(world, 'RESERVED', 3, 'EXPIRED');
    world.reservations.failFor(ids[1]!);
    const result = await world.useCase.execute(null);

    expect(await statusesOf(world, ids)).toEqual(['EXPIRED', 'RESERVED', 'EXPIRED']);
    expect(result.readErrors.map((entry) => entry.orderId)).toEqual([ids[1]]);
    expect(result.readErrors[0]?.error).toBeInstanceOf(Error);
    expect([result.reconciled, result.failed]).toEqual([3, []]);
  });

  it('un pedido cuyo guardado lanza va a failed y la pasada sigue con los demás', async () => {
    const world = setup();
    const ids = seedMany(world, 'RESERVED', 3, 'EXPIRED');
    world.orders.failModifyOnCall(2);
    const result = await world.useCase.execute(null);

    expect(await statusesOf(world, ids)).toEqual(['EXPIRED', 'RESERVED', 'EXPIRED']);
    expect(result.failed.map((entry) => entry.orderId)).toEqual([ids[1]]);
    expect(result.reconciled + result.failed.length).toBe(3);
  });
}

function readErrorCases(): void {
  it('OL «Read error on an overdue reserving order»: vence y devuelve el error con su id', async () => {
    const world = setup();
    const id = seed(world, 'RESERVING', ['REQUESTED']);
    world.reservations.failFor(id);
    world.clock.advance(120_000);
    const result = await world.useCase.execute(null);

    expect((await stored(world, id)).expireReason).toBe('RESERVING_TIMEOUT');
    expect(result.readErrors.map((entry) => entry.orderId)).toEqual([id]);
  });

  it('devuelve las filas ignoradas con el id del pedido', async () => {
    const world = setup();
    const id = seed(world, 'RESERVED');
    world.reservations.set(id, [snap(reservationOf(id), 1, 'ACTIVE'), snap('res-7', 7, 'ACTIVE')]);
    const result = await world.useCase.execute(null);

    expect(result.ignored).toEqual([{ orderId: id, reservationIds: ['res-7'] }]);
  });
}

describe('ReconcileOpenOrdersUseCase', () => {
  lostNoticeCases();
  waitingCases();
  heldCases();
  evenCases();
  errorCases();
  readErrorCases();
});

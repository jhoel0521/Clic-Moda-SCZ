import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  OrderNotFoundError,
  OrderSaleInProgressError,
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
  typesOf,
  type LineSpec,
  type OrderOptions,
} from '../../testing/order-builders.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { CancelOrderUseCase } from './cancel-order.use-case.js';
import { GetOrderUseCase } from './get-order.use-case.js';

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
  const cancel = new CancelOrderUseCase(orders, reservations, clock, SETTINGS);
  const get = new GetOrderUseCase(orders, reservations);
  return { store, orders, clock, reservations, cancel, get };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus, lines: LineSpec[], options: OrderOptions = {}) {
  const order = orderIn(status, lines, options);
  world.store.orders.set(order.id, order);
  return order;
}

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const cancelIt = (world: World, by = STAFF_ID) => world.cancel.execute({ orderId: ORDER_ID, by });

function cancelCases(): void {
  it('OL «Cancel twice»: la segunda vez devuelve el pedido CANCELLED sin cambios', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    const first = await cancelIt(world);
    world.clock.advance(1000);
    const second = await cancelIt(world);

    expect(second).toEqual(first);
    expect(second.status).toBe('CANCELLED');
    expect(typesOf(world.store.published)).toEqual(['order.cancelled']);
  });

  it('OL «Cancel a paid order»: 409 y nada cambia', async () => {
    const world = setup();
    const before = seed(world, 'PAID', ['SOLD'], { paid: true });
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'SOLD')]);
    await expect(cancelIt(world)).rejects.toBeInstanceOf(OrderTransitionConflictError);

    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
    expect(world.store.published).toEqual([]);
  });
}

function reconcileFirstCases(): void {
  it('OL «Cancel reconciles first»: pasa por EXPIRED con TTL y queda CANCELLED', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'EXPIRED')]);
    const result = await cancelIt(world);

    expect(result).toMatchObject({ status: 'CANCELLED', expireReason: 'TTL' });
    expect(typesOf(world.store.published)).toEqual(['order.expired', 'order.cancelled']);
  });

  it('OL «Cancel an order that reconciles to paid»: 409 y el pedido queda PAID', async () => {
    const world = setup();
    seed(world, 'CONFIRMING', ['ACTIVE'], { paid: true });
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'SOLD')]);
    await expect(cancelIt(world)).rejects.toBeInstanceOf(OrderTransitionConflictError);

    expect((await stored(world)).status).toBe('PAID');
    expect(typesOf(world.store.published)).toEqual(['order.paid']);
  });
}

function readFailureCases(): void {
  it('OL «Confirm and cancel when the reservation read fails» (cancelar): no cambia nada', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.failFor(ORDER_ID);
    await expect(cancelIt(world)).rejects.toThrow(/falló/);

    const after = await stored(world);
    expect([after.status, after.paymentClaimedAt]).toEqual(['RESERVED', null]);
    expect(world.store.published).toEqual([]);
  });

  it('OL «Order id that is not a uuid» (cancelar): OrderNotFoundError sin leer reservas', async () => {
    const world = setup();
    await expect(world.cancel.execute({ orderId: 'abc', by: STAFF_ID })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );

    expect(world.reservations.reads).toEqual([]);
    expect(world.store.published).toEqual([]);
  });
}

const NOT_APPLIED = { paid: true, attentionReason: 'SALE_NOT_APPLIED' } as const;

function saleCasesA(): void {
  it('con una venta todavía en la cola da SALE_IN_PROGRESS y el pedido no cambia', async () => {
    const world = setup();
    const before = seed(world, 'CONFIRMING', ['ACTIVE'], NOT_APPLIED);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'FROZEN')]);
    world.reservations.pendingSale(resOf(1));
    await expect(cancelIt(world)).rejects.toBeInstanceOf(OrderSaleInProgressError);

    expect((await stored(world)).snapshot()).toEqual(before.snapshot());
    expect([world.store.published, world.reservations.reads]).toEqual([[], []]);
  });
}

function saleCasesB(): void {
  it('sin venta en la cola bloquea las ventas, relee y cancela', async () => {
    const world = setup();
    seed(world, 'CONFIRMING', ['ACTIVE'], NOT_APPLIED);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'FROZEN')]);
    const result = await cancelIt(world);

    const ref = { reservationId: resOf(1), variantId: 'variant-1', units: 1 };
    expect(world.reservations.blocks.map((call) => call.items)).toEqual([[ref]]);
    expect(result.status).toBe('CANCELLED');
    expect(world.reservations.enqueueSale(resOf(1))).toBe(0);
    expect(world.reservations.reads).toEqual([ORDER_ID]);
  });
}

function saleCasesC(): void {
  it('un CONFIRMING sin el caso de venta no bloquea nada', async () => {
    const world = setup();
    seed(world, 'CONFIRMING', ['ACTIVE'], { paid: true });
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'FROZEN')]);
    await cancelIt(world).catch(() => null);

    expect(world.reservations.blocks).toEqual([]);
  });
}

function saleCases(): void {
  saleCasesA();
  saleCasesB();
  saleCasesC();
}

function getCases(): void {
  it('devuelve el pedido con el estado real de sus reservas', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    const result = await world.get.execute({ orderId: ORDER_ID, onlyPaid: false });

    expect(result).toMatchObject({ id: ORDER_ID, status: 'RESERVED' });
    expect(result.lines[0]?.reservationStatus).toBe('ACTIVE');
  });

  it('OL «Dispatch reads an unpaid order»: con onlyPaid, un RESERVED da OrderNotFoundError', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    const queries = [ORDER_ID, randomUUID(), 'no-es-uuid'].map((orderId) => ({
      orderId,
      onlyPaid: orderId === ORDER_ID,
    }));

    for (const query of queries) {
      await expect(world.get.execute(query)).rejects.toBeInstanceOf(OrderNotFoundError);
    }
  });
}

function paidCases(): void {
  it('con onlyPaid, un pedido PAID se devuelve', async () => {
    const world = setup();
    seed(world, 'PAID', ['SOLD'], { paid: true });

    expect((await world.get.execute({ orderId: ORDER_ID, onlyPaid: true })).status).toBe('PAID');
  });
}

const LUIS = '44444444-4444-4444-8444-444444444444';

function refundCases(): void {
  it('OR «Cancelled after a late payment»: queda CANCELLED con una UNUSED DUE a nombre de quien cancela', async () => {
    const world = setup();
    const late = { paid: true, attentionReason: 'LATE_PAYMENT_NO_STOCK' as const };
    seed(world, 'EXPIRED', [{ status: 'EXPIRED', priceCents: 28000 }], late);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'EXPIRED')]);

    const result = await cancelIt(world, LUIS);

    expect(result.status).toBe('CANCELLED');
    expect((await stored(world)).refunds).toEqual([
      expect.objectContaining({
        kind: 'UNUSED',
        status: 'DUE',
        amountCents: 28000,
        openedBy: LUIS,
      }),
    ]);
  });

  it('OR «Cancelled without a payment»: un RESERVED sin pago no tiene ninguna devolución', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);

    await cancelIt(world, LUIS);

    expect((await stored(world)).refunds).toEqual([]);
  });
}

describe('CancelOrderUseCase y GetOrderUseCase', () => {
  refundCases();
  cancelCases();
  reconcileFirstCases();
  readFailureCases();
  saleCases();
  getCases();
  paidCases();
});

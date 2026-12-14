import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { ImmediateSettleWaiter } from '../../testing/immediate-settle-waiter.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import {
  BASE_TIME,
  ORDER_ID,
  orderIn,
  resOf,
  snap,
  typesOf,
} from '../../testing/order-builders.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { ConfirmPaymentUseCase } from './confirm-payment.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};
const CONFIRMER = '44444444-4444-4444-8444-444444444444';
const COMMAND = { orderId: ORDER_ID, confirmedBy: CONFIRMER };

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const waiter = new ImmediateSettleWaiter(orders);
  const useCase = new ConfirmPaymentUseCase(orders, reservations, waiter, clock, SETTINGS);
  const order = orderIn('RESERVED', ['ACTIVE']);
  store.orders.set(order.id, order);
  return { store, orders, clock, reservations, useCase };
}
type World = ReturnType<typeof setup>;

const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const count = (world: World, type: string): number =>
  world.store.published.filter((event) => event.type === type).length;

function crashCases(): void {
  it('OL «Confirm again after a crash between freezing and saving»: sigue a CONFIRMING', async () => {
    const world = setup();
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    world.orders.failModifyOnCall(2);
    await expect(world.useCase.execute(COMMAND)).rejects.toThrow(/a propósito/);
    const crashed = await stored(world);
    world.clock.advance(1000);
    const result = await world.useCase.execute(COMMAND);

    expect([crashed.status, crashed.paymentClaimedBy]).toEqual(['RESERVED', CONFIRMER]);
    expect(result).toMatchObject({ status: 'CONFIRMING', attempt: 1 });
    expect(result.paymentClaimedAt).toEqual(crashed.paymentClaimedAt);
    expect(result.lines[0]?.reservationStatus).toBe('FROZEN');
    expect(typesOf(world.store.published)).toEqual(['order.payment_confirmed']);
  });
}

function otherReservationsCases(): void {
  it('OL «Other reservations after freezing»: sigue RESERVED sin order.payment_confirmed', async () => {
    const world = setup();
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
    const renewed = orderIn('RESERVED', [{ status: 'ACTIVE', reservationId: 'res-1-b' }], {
      attempt: 2,
      paid: true,
    });
    world.reservations.onFreeze(() => {
      world.store.orders.set(ORDER_ID, renewed);
    });
    const result = await world.useCase.execute(COMMAND);

    expect(result).toMatchObject({ status: 'RESERVED', attempt: 2 });
    expect((await stored(world)).lines[0]?.reservationId).toBe('res-1-b');
    expect(count(world, 'order.payment_confirmed')).toBe(0);
    expect(world.store.published).toEqual([]);
  });
}

function finishedCases(): void {
  it('OL «Freezing fails because another confirmation finished»: sin intento nuevo', async () => {
    const world = setup();
    // La reserva se lee ACTIVE, pero su vencimiento ya llegó: el congelamiento falla.
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE', { expiresAt: BASE_TIME })]);
    world.reservations.onFreeze(() => {
      world.store.orders.set(ORDER_ID, orderIn('CONFIRMING', ['ACTIVE'], { paid: true }));
      world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'SOLD')]);
    });
    const result = await world.useCase.execute(COMMAND);

    expect(['CONFIRMING', 'PAID']).toContain(result.status);
    expect(result.attempt).toBe(1);
    expect((await stored(world)).lines[0]?.reservationId).toBe(resOf(1));
    expect(count(world, 'order.placed')).toBe(0);
  });
}

describe('ConfirmPaymentUseCase: caídas y carreras', () => {
  crashCases();
  otherReservationsCases();
  finishedCases();
});

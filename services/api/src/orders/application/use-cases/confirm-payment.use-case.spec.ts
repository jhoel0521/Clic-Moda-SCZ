import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderRefund } from '../../domain/entities/order-refund.js';
import {
  OrderNotFoundError,
  OrderStatusChangedError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { ImmediateSettleWaiter } from '../../testing/immediate-settle-waiter.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import {
  BASE_TIME,
  CUSTOMER_ID,
  ORDER_ID,
  orderIn,
  refundOf,
  resOf,
  snap,
  typesOf,
  type LineSpec,
  type OrderOptions,
} from '../../testing/order-builders.js';
import type { ConfirmPaymentCommand } from '../dtos/order.dtos.js';
import type { OrderSettings } from '../ports/order-settings.js';
import type { SettleWaiterPort } from '../ports/settle-waiter.port.js';
import { ConfirmPaymentUseCase } from './confirm-payment.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};
const CONFIRMER = '44444444-4444-4444-8444-444444444444';

// Un waiter que anota cada espera, corre `onWait` y después lee el pedido como el fake.
class SpyWaiter implements SettleWaiterPort {
  readonly calls: { timeoutMs: number; settled: (status: OrderStatus) => boolean }[] = [];
  onWait: () => void = () => undefined;

  constructor(private readonly inner: SettleWaiterPort) {}

  async waitUntil(orderId: string, settled: (status: OrderStatus) => boolean, timeoutMs: number) {
    this.calls.push({ timeoutMs, settled });
    this.onWait();
    return this.inner.waitUntil(orderId, settled, timeoutMs);
  }
}

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const waiter = new SpyWaiter(new ImmediateSettleWaiter(orders));
  const useCase = new ConfirmPaymentUseCase(orders, reservations, waiter, clock, SETTINGS);
  return { store, orders, clock, reservations, waiter, useCase };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus, lines: LineSpec[], options: OrderOptions = {}) {
  const order = orderIn(status, lines, options);
  world.store.orders.set(order.id, order);
  return order;
}

// Un pedido RESERVED de 1 par con su reserva ACTIVE.
function reserved(world: World): void {
  seed(world, 'RESERVED', ['ACTIVE']);
  world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE')]);
}

const confirm = (change: Partial<ConfirmPaymentCommand> = {}): ConfirmPaymentCommand => ({
  ...{ orderId: ORDER_ID, confirmedBy: CONFIRMER },
  ...change,
});
const stored = async (world: World): Promise<Order> => (await world.orders.findById(ORDER_ID))!;
const count = (world: World, type: string): number =>
  world.store.published.filter((event) => event.type === type).length;

function twiceCases(): void {
  it('OL «Confirm twice»: la segunda confirmación no publica otro order.payment_confirmed', async () => {
    const world = setup();
    reserved(world);
    const first = await world.useCase.execute(confirm());
    world.clock.advance(1000);
    const second = await world.useCase.execute(confirm());

    expect([first.status, second.status]).toEqual(['CONFIRMING', 'CONFIRMING']);
    expect(count(world, 'order.payment_confirmed')).toBe(1);
    expect(second.paymentClaimedAt).toEqual(first.paymentClaimedAt);
    expect(second.lines[0]?.reservationStatus).toBe('FROZEN');
  });

  it('OL «Confirm twice at the same time»: un solo order.payment_confirmed', async () => {
    const world = setup();
    reserved(world);
    const results = await Promise.all([
      world.useCase.execute(confirm()),
      world.useCase.execute(confirm({ confirmedBy: randomUUID() })),
    ]);

    expect(results.map((result) => result.status)).toEqual(['CONFIRMING', 'CONFIRMING']);
    expect(count(world, 'order.payment_confirmed')).toBe(1);
    expect((await stored(world)).paymentClaimedBy).toBe(CONFIRMER);
  });
}

function confirmingCases(): void {
  it('OL «Confirm a confirming order»: espera y devuelve el pedido PAID, sin otra venta', async () => {
    const world = setup();
    seed(world, 'CONFIRMING', ['ACTIVE'], { paid: true });
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'FROZEN')]);
    world.waiter.onWait = () =>
      world.store.orders.set(ORDER_ID, orderIn('PAID', ['SOLD'], { paid: true }));
    const result = await world.useCase.execute(confirm());

    expect(result.status).toBe('PAID');
    expect(world.waiter.calls).toHaveLength(1);
    expect(count(world, 'order.payment_confirmed')).toBe(0);
  });
}

async function expectConflict(world: World): Promise<void> {
  await expect(world.useCase.execute(confirm())).rejects.toBeInstanceOf(
    OrderTransitionConflictError
  );
}

function closedCases(): void {
  for (const status of ['CANCELLED', 'REJECTED'] as const) {
    it(`OL «Confirm a closed order» (${status}): 409 con el pago anotado y guardado`, async () => {
      const world = setup();
      seed(world, status, ['RELEASED']);
      await expectConflict(world);

      const after = await stored(world);
      expect([after.status, after.paymentClaimedBy]).toEqual([status, CONFIRMER]);
      expect(after.attentionReason).toBe('PAYMENT_ON_CLOSED_ORDER');
      expect(typesOf(world.store.published)).toEqual(['order.attention_required']);
      expect(after.refunds.map((r) => `${r.kind}:${r.status}:${r.amountCents}`)).toEqual([
        'UNUSED:DUE:10000',
      ]);
    });
  }
}

function rejectedSameCallCases(): void {
  it('OL «Confirm an order that the same call rejects»: REJECTED, 409 y el pago anotado', async () => {
    const world = setup();
    seed(world, 'RESERVING', ['REQUESTED']);
    const rejected = snap(resOf(1), 1, 'REJECTED', { rejectReason: 'INSUFFICIENT_STOCK' });
    world.reservations.set(ORDER_ID, [rejected]);
    await expectConflict(world);

    const after = await stored(world);
    expect([after.status, after.paymentClaimedBy]).toEqual(['REJECTED', CONFIRMER]);
    expect(after.attentionReason).toBe('PAYMENT_ON_CLOSED_ORDER');
    expect(typesOf(world.store.published)).toEqual(['order.rejected', 'order.attention_required']);
  });
}

// Un pedido cancelado de Bs 280,00 con el pago anotado y su `UNUSED` en el estado dado.
function cancelledWith(world: World, unused: Partial<OrderRefund>): void {
  const refund = refundOf({ kind: 'UNUSED', amountCents: 28000, note: null, ...unused });
  seed(world, 'CANCELLED', [{ status: 'RELEASED', priceCents: 28000 }], {
    ...{ paid: true, refunds: [refund] },
  });
}

const DONE_UNUSED: Partial<OrderRefund> = {
  ...{
    status: 'DONE' as const,
    returnedCents: 28000,
    method: 'QR' as const,
    doneAt: BASE_TIME,
    doneBy: CONFIRMER,
  },
  lastKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

const statuses = (order: Order): string[] =>
  order.refunds.map(({ kind, status }) => `${kind}:${status}`);

function closedRefundCases(): void {
  it('OR «Payment of a rejected order»: las dos confirmaciones dan 409 y queda una sola UNUSED DUE', async () => {
    const world = setup();
    seed(world, 'REJECTED', [{ status: 'REJECTED', priceCents: 28000 }]);
    await expectConflict(world);
    world.clock.advance(1000);
    await expectConflict(world);

    const after = await stored(world);
    expect(statuses(after)).toEqual(['UNUSED:DUE']);
    expect(after.refunds[0]?.amountCents).toBe(28000);
  });

  it('OR «Payment confirmed again after the refund»: 409, una sola UNUSED DONE y sin motivo', async () => {
    const world = setup();
    cancelledWith(world, DONE_UNUSED);
    await expectConflict(world);

    const after = await stored(world);
    expect([statuses(after), after.attentionReason]).toEqual([['UNUSED:DONE'], null]);
  });
}

function closedVoidCases(): void {
  it('OR «Payment confirmed after the refund was removed»: 409, sin otra y con PAYMENT_ON_CLOSED_ORDER', async () => {
    const world = setup();
    cancelledWith(world, {
      ...{ status: 'VOID' as const, voidNote: 'No pagó', voidedAt: BASE_TIME, voidedBy: CONFIRMER },
    });
    await expectConflict(world);

    const after = await stored(world);
    expect([statuses(after), after.attentionReason]).toEqual([
      ['UNUSED:VOID'],
      'PAYMENT_ON_CLOSED_ORDER',
    ]);
  });

  it('OL «Confirm a closed order whose refund is registered»: 409 sin motivo y sin aviso', async () => {
    const world = setup();
    cancelledWith(world, DONE_UNUSED);
    await expectConflict(world);

    expect((await stored(world)).attentionReason).toBeNull();
    expect(count(world, 'order.attention_required')).toBe(0);
  });
}

function lateCases(): void {
  it('OL «Reserved order with an expired line is reconciled before paying late»', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'EXPIRED')]);
    const result = await world.useCase.execute(confirm());

    expect(result).toMatchObject({ status: 'RESERVING', attempt: 2, paymentClaimedBy: CONFIRMER });
    expect(typesOf(world.store.published)).toEqual(['order.expired', 'order.placed']);
    expect(world.store.published[0]?.toPayload()).toMatchObject({ reason: 'TTL' });
    expect(result.attentionReason).toBeNull();
  });

  it('OL «Reserved order whose reservation cannot be frozen»: toma el pago tardío', async () => {
    const world = setup();
    seed(world, 'RESERVED', ['ACTIVE']);
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'ACTIVE', { expiresAt: BASE_TIME })]);
    const result = await world.useCase.execute(confirm());

    expect(result).toMatchObject({ status: 'RESERVING', attempt: 2, paymentClaimedBy: CONFIRMER });
    expect((await stored(world)).lines[0]?.reservationId).not.toBe(resOf(1));
    expect(typesOf(world.store.published)).toEqual(['order.placed']);
    const placed = world.store.published[0]?.toPayload() as unknown as {
      release: { reservationId: string }[];
    };
    expect(placed.release.map((ref) => ref.reservationId)).toEqual([resOf(1)]);
  });
}

function capCases(): void {
  it('OL «Late payment is not capped»: con 2 pares apartados, el pago tardío reserva otra vez', async () => {
    const world = setup();
    for (const n of [1, 2]) {
      const other = orderIn('RESERVED', [{ status: 'ACTIVE', reservationId: `otro-${n}` }], {
        id: randomUUID(),
        customerId: CUSTOMER_ID,
      });
      world.store.orders.set(other.id, other);
    }
    seed(world, 'EXPIRED', ['EXPIRED'], { expireReason: 'TTL' });
    world.reservations.set(ORDER_ID, [snap(resOf(1), 1, 'EXPIRED')]);
    const result = await world.useCase.execute(confirm());

    expect(result).toMatchObject({ status: 'RESERVING', attempt: 2 });
    expect(typesOf(world.store.published)).toEqual(['order.placed']);
  });
}

function readFailureCases(): void {
  it('OL «Confirm and cancel when the reservation read fails» (confirmar): no cambia nada', async () => {
    const world = setup();
    reserved(world);
    world.reservations.failFor(ORDER_ID);
    await expect(world.useCase.execute(confirm())).rejects.toThrow(/falló/);

    const after = await stored(world);
    expect([after.status, after.paymentClaimedAt]).toEqual(['RESERVED', null]);
    expect(world.store.published).toEqual([]);
  });

  it('un id desconocido da OrderNotFoundError', async () => {
    const world = setup();
    await expect(world.useCase.execute(confirm({ orderId: randomUUID() }))).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
  });

  it('OL «Order id that is not a uuid»: OrderNotFoundError sin leer reservas ni publicar', async () => {
    const world = setup();
    await expect(world.useCase.execute(confirm({ orderId: 'abc' }))).rejects.toBeInstanceOf(
      OrderNotFoundError
    );

    expect(world.reservations.reads).toEqual([]);
    expect(world.store.published).toEqual([]);
  });
}

function waitCases(): void {
  it('OL «Shorter wait per call on confirm»: con 0 ms devuelve enseguida el pedido CONFIRMING', async () => {
    const world = setup();
    reserved(world);
    const result = await world.useCase.execute(confirm({ maxWaitMs: 0 }));

    expect(result.status).toBe('CONFIRMING');
    expect(world.waiter.calls.map((call) => call.timeoutMs)).toEqual([0]);
  });

  it('espera hasta salir de RESERVING y de CONFIRMING, como mucho settleWaitMs', async () => {
    const world = setup();
    reserved(world);
    await world.useCase.execute(confirm({ maxWaitMs: 60_000 }));

    const [call] = world.waiter.calls;
    expect(call?.timeoutMs).toBe(5000);
    const statuses = ['RESERVING', 'CONFIRMING', 'RESERVED', 'PAID', 'EXPIRED'] as const;
    expect(statuses.map((status) => call?.settled(status))).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
  });
}

function expectedStatusCases(): void {
  it('OL «Expected status matches»: con RESERVED esperado confirma igual', async () => {
    const world = setup();
    reserved(world);

    const result = await world.useCase.execute(confirm({ expectedStatus: 'RESERVED' }));

    expect(result.status).toBe('CONFIRMING');
  });

  it.each(['EXPIRED', 'CANCELLED', 'CONFIRMING', 'PAID'] as const)(
    'OL «Expected status no longer holds» (%s): 409 con el estado y sin anotar el pago',
    async (status) => {
      const world = setup();
      seed(world, status, ['ACTIVE']);

      const error = await world.useCase
        .execute(confirm({ expectedStatus: 'RESERVED' }))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(OrderStatusChangedError);
      expect((error as OrderStatusChangedError).details).toEqual({ status });
      expect((await stored(world)).paymentClaimedBy).toBeNull();
    }
  );

  expectedStatusOtherCases();
}

function expectedStatusOtherCases(): void {
  it('OL «Without expected status»: un pedido EXPIRED sigue tomando el pago tardío', async () => {
    const world = setup();
    seed(world, 'EXPIRED', ['EXPIRED']);

    const result = await world.useCase.execute(confirm());

    expect(result.status).not.toBe('EXPIRED');
  });

  it('un estado esperado distinto de RESERVED es un error en expectedStatus', async () => {
    const world = setup();
    reserved(world);

    await expect(world.useCase.execute(confirm({ expectedStatus: 'PAID' }))).rejects.toMatchObject({
      issues: [{ field: 'expectedStatus' }],
    });
  });
}

describe('ConfirmPaymentUseCase', () => {
  twiceCases();
  confirmingCases();
  closedCases();
  rejectedSameCallCases();
  closedRefundCases();
  closedVoidCases();
  lateCases();
  capCases();
  readFailureCases();
  waitCases();
  expectedStatusCases();
});

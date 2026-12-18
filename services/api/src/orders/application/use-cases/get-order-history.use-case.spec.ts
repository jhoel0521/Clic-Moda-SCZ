import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { InMemoryOrderHistoryReader } from '../../testing/in-memory-order-history.reader.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { BASE_TIME, ORDER_ID, orderIn, STAFF_ID } from '../../testing/order-builders.js';
import { GetOrderHistoryUseCase } from './get-order-history.use-case.js';

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const reader = new InMemoryOrderHistoryReader(store);
  const readSpy = vi.spyOn(reader, 'read');
  const findSpy = vi.spyOn(orders, 'findById');
  const clock = new FakeClock(BASE_TIME);
  const useCase = new GetOrderHistoryUseCase(orders, reader);
  return { store, orders, readSpy, findSpy, clock, useCase };
}
type World = ReturnType<typeof setup>;

function seed(world: World, status: OrderStatus): void {
  world.store.orders.set(ORDER_ID, orderIn(status, ['SOLD'], { deliveryMode: 'PICKUP' }));
}

function log(world: World, kind: 'PREPARED' | 'SENT', minutes: number): void {
  const at = new Date(BASE_TIME.getTime() + minutes * 60_000);
  world.store.deliveryLog.push({ orderId: ORDER_ID, kind, detail: null, at, by: STAFF_ID });
}

function readCases(): void {
  it('OD «History»: devuelve las anotaciones del pedido, la más nueva primero', async () => {
    const world = setup();
    seed(world, 'PAID');
    log(world, 'PREPARED', 10);
    log(world, 'SENT', 20);

    const { items } = await world.useCase.execute({ orderId: ORDER_ID, onlyPaid: false });

    expect(items.filter((item) => item.kind !== 'PAID').map((item) => item.kind)).toEqual([
      ...['SENT', 'PREPARED'],
    ]);
  });

  it('un pedido sin cambios da una lista vacía, no 404', async () => {
    const world = setup();
    seed(world, 'RESERVED');

    expect(await world.useCase.execute({ orderId: ORDER_ID, onlyPaid: false })).toEqual({
      items: [],
    });
  });
}

function notFoundCases(): void {
  it('un id que no es uuid da 404 sin leer el repositorio ni el historial', async () => {
    const world = setup();

    await expect(world.useCase.execute({ orderId: 'abc', onlyPaid: false })).rejects.toBeInstanceOf(
      OrderNotFoundError
    );
    expect(world.findSpy).not.toHaveBeenCalled();
    expect(world.readSpy).not.toHaveBeenCalled();
  });

  it('un pedido que no existe da 404 y no se lee el historial', async () => {
    const world = setup();

    const promise = world.useCase.execute({ orderId: randomUUID(), onlyPaid: false });

    await expect(promise).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(world.readSpy).not.toHaveBeenCalled();
  });
}

function onlyPaidCases(): void {
  it('OD «Dispatch on an unpaid order»: con onlyPaid un pedido RESERVED da 404 y no se lee el historial', async () => {
    const world = setup();
    seed(world, 'RESERVED');

    const promise = world.useCase.execute({ orderId: ORDER_ID, onlyPaid: true });

    await expect(promise).rejects.toBeInstanceOf(OrderNotFoundError);
    expect(world.readSpy).not.toHaveBeenCalled();
  });

  it('con onlyPaid un pedido PAID sí se lee', async () => {
    const world = setup();
    seed(world, 'PAID');

    const result = await world.useCase.execute({ orderId: ORDER_ID, onlyPaid: true });

    expect(Array.isArray(result.items)).toBe(true);
    expect(world.readSpy).toHaveBeenCalledWith(ORDER_ID);
  });
}

const ANA = STAFF_ID;
const LUIS = '44444444-4444-4444-8444-444444444444';
const minute = (n: number): Date => new Date(BASE_TIME.getTime() + n * 60_000);

// Cambia el pedido guardado con una acción del dominio, como lo haría su caso de uso.
const change = (world: World, fn: (order: Order) => unknown, at: Date) =>
  world.orders.modify(ORDER_ID, fn, at);

// Ana cierra un pedido de Bs 280,00; Luis registra en efectivo, corrige y registra por QR.
async function closedAndRegistered(world: World): Promise<void> {
  const paid = { paid: true, paidAt: BASE_TIME, deliveryMode: 'PICKUP' as const };
  const lines = [{ status: 'SOLD' as const, priceCents: 28000 }];
  world.store.orders.set(ORDER_ID, orderIn('PAID', lines, paid));
  const close = { reason: 'PAIR_MISSING' as const, note: null, restockLines: [] };
  await change(world, (order) => order.returnOrder(close, ANA, minute(1)), minute(1));
  const cash = { amountCents: 28000, method: 'CASH' as const, key: randomUUID() };
  await change(world, (order) => order.settleRefund(1, cash, LUIS, minute(2)), minute(2));
  await change(world, (order) => order.reopenRefund(1, minute(2), LUIS, minute(3)), minute(3));
  const qr = { amountCents: 28000, method: 'QR' as const, key: randomUUID() };
  await change(world, (order) => order.settleRefund(1, qr, LUIS, minute(4)), minute(4));
}

function refundCases(): void {
  it('OD «Refund registered and corrected»: el cierre, la devolución, los dos registros y la corrección', async () => {
    const world = setup();
    world.store.staffNames.set(ANA, 'Ana');
    world.store.staffNames.set(LUIS, 'Luis');
    await closedAndRegistered(world);

    const { items } = await world.useCase.execute({ orderId: ORDER_ID, onlyPaid: false });

    expect(items.map((item) => [item.kind, item.detail, item.by, item.at])).toEqual([
      ['REFUND_DONE', 'QR 28000', 'Luis', minute(4)],
      ['REFUND_BACK', 'CASH 28000', 'Luis', minute(3)],
      ['REFUND_DONE', 'CASH 28000', 'Luis', minute(2)],
      ['REFUND_DUE', 'RETURN 28000', 'Ana', minute(1)],
      ['RETURNED', expect.anything(), 'Ana', minute(1)],
      ['PAID', null, 'Ana', BASE_TIME],
    ]);
  });
}

function cancelledHistoryCases(): void {
  it('OD «History of a cancelled order»: trae la devolución abierta aunque nunca estuvo PAID', async () => {
    const world = setup();
    const late = { paid: true, attentionReason: 'LATE_PAYMENT_NO_STOCK' as const };
    const lines = [{ status: 'EXPIRED' as const, priceCents: 28000 }];
    world.store.orders.set(ORDER_ID, orderIn('EXPIRED', lines, late));
    await change(world, (order) => order.cancel([], ANA, minute(1)), minute(1));

    const { items } = await world.useCase.execute({ orderId: ORDER_ID, onlyPaid: false });

    expect(items.map((item) => [item.kind, item.detail])).toEqual([['REFUND_DUE', 'UNUSED 28000']]);
  });
}

describe('GetOrderHistoryUseCase: devoluciones', () => {
  refundCases();
  cancelledHistoryCases();
});

describe('GetOrderHistoryUseCase', () => {
  readCases();
  notFoundCases();
  onlyPaidCases();
});

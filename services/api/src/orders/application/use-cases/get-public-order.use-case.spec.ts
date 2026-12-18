import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { Order } from '../../domain/entities/order.entity.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import type { OrderSource } from '../../domain/value-objects/order-values.js';
import { FakeCatalogPricing } from '../../testing/fake-catalog-pricing.js';
import { FakeCustomerDirectory } from '../../testing/fake-customer-directory.js';
import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { ImmediateSettleWaiter } from '../../testing/immediate-settle-waiter.js';
import { InMemoryCartsRepository } from '../../testing/in-memory-carts.repository.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { refundOf, STAFF_ID } from '../../testing/order-builders.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { GetPublicOrderUseCase } from './get-public-order.use-case.js';
import { PlaceOrderUseCase } from './place-order.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock();
  const reservations = new FakeOrderReservations(clock);
  const pricing = new FakeCatalogPricing();
  const descriptions = new FakeLineDescriptions();
  const place = new PlaceOrderUseCase(
    ...[orders, new InMemoryCartsRepository(store), new FakeCustomerDirectory(), pricing],
    ...[reservations, new ImmediateSettleWaiter(orders), clock, SETTINGS]
  );
  const describeLines = new DescribeOrderLinesUseCase(descriptions);
  const useCase = new GetPublicOrderUseCase(orders, reservations, describeLines);
  const spies = {
    listByHolder: vi.spyOn(reservations, 'listByHolder'),
    describe: vi.spyOn(descriptions, 'describe'),
    modify: vi.spyOn(orders, 'modify'),
  };
  return { store, pricing, descriptions, place, useCase, spies };
}
type World = ReturnType<typeof setup>;

// Crea un pedido del origen dado y devuelve su id.
async function placed(world: World, source: OrderSource): Promise<string> {
  const variantId = randomUUID();
  const names = {
    variantId,
    sku: 'SAN-37',
    productName: 'Sandalia Mia',
    size: '37',
    color: 'Beige',
  };
  world.pricing.set({ ...names, priceCents: 28000, available: 5, published: true });
  world.descriptions.set({ ...names, slug: 'sandalia-mia', photos: [] });
  const { order } = await world.place.execute({
    ...{ source, customer: { phone: '+59170000001', name: 'Ana' }, cartCode: null },
    ...{ lines: [{ variantId, units: 1 }], deliveryMode: 'PICKUP', ref: null },
    ...{ recipientName: 'Ana', idempotencyKey: 'pedido-000001' },
    createdBy: source === 'STAFF' ? STAFF_ID : null,
  });
  Object.values(world.spies).forEach((spy) => spy.mockClear());
  return order.id;
}

function viewCases(): void {
  it('un pedido WEB devuelve su vista con las líneas descritas', async () => {
    const world = setup();
    const orderId = await placed(world, 'WEB');

    const view = await world.useCase.execute({ orderId });

    expect(view).toMatchObject({ id: orderId, status: 'RESERVING', deliveryMode: 'PICKUP' });
    expect(view.code).toMatch(/^[A-Z]-\d{4}$/);
    expect(view.lines[0]).toMatchObject({ productName: 'Sandalia Mia', sku: 'SAN-37' });
  });
}

function linkCodeCases(): void {
  it('WC «Follow by link code»: el código de enlace, también en minúsculas, da la misma vista', async () => {
    const world = setup();
    const orderId = await placed(world, 'WEB');
    const byId = await world.useCase.execute({ orderId });

    const byCode = await world.useCase.execute({ orderId: byId.linkCode });
    const lower = await world.useCase.execute({ orderId: byId.linkCode.toLowerCase() });

    expect([byCode.id, lower.id]).toEqual([orderId, orderId]);
    expect(byId.linkCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
  });

  it('LK «Readable code is not a link»: A-0012 y A0012 dan OrderNotFoundError', async () => {
    const world = setup();
    await placed(world, 'WEB');

    for (const orderId of ['A-0012', 'A0012']) {
      await expect(world.useCase.execute({ orderId })).rejects.toBeInstanceOf(OrderNotFoundError);
    }
  });
}

function notPublicCases(): void {
  it('WC «Staff order is not public»: STAFF, inexistente y «abc» dan lo mismo sin leer reservas', async () => {
    const world = setup();
    const staffId = await placed(world, 'STAFF');

    for (const orderId of [staffId, randomUUID(), 'abc']) {
      await expect(world.useCase.execute({ orderId })).rejects.toBeInstanceOf(OrderNotFoundError);
    }
    expect(world.spies.listByHolder).not.toHaveBeenCalled();
    expect(world.spies.describe).not.toHaveBeenCalled();
  });
}

function readOnlyCases(): void {
  it('la lectura no escribe: no llama a modify', async () => {
    const world = setup();
    const orderId = await placed(world, 'WEB');

    await world.useCase.execute({ orderId });

    expect(world.spies.listByHolder).toHaveBeenCalledTimes(1);
    expect(world.spies.modify).not.toHaveBeenCalled();
  });
}

const DONE_AT = new Date('2026-12-17T15:00:00.000Z');

// Las tres devoluciones del escenario: una `DUE`, una `DONE` por QR con nota y una `VOID`.
const REFUNDS = [
  refundOf({ no: 1, amountCents: 20000, note: 'Pagó dos veces' }),
  refundOf({
    ...{ no: 2, kind: 'RETURN', note: null, status: 'DONE', amountCents: 28000 },
    ...{ returnedCents: 25000, method: 'QR', doneNote: 'Pagó 250 por la rebaja' },
    ...{ doneAt: DONE_AT, doneBy: STAFF_ID, lastKey: randomUUID() },
  }),
  refundOf({
    ...{ no: 3, status: 'VOID', voidNote: 'No era de ella', voidedAt: DONE_AT },
    ...{ voidedBy: STAFF_ID, lastKey: randomUUID() },
  }),
];

// Le pone al pedido guardado las devoluciones del escenario.
function withRefunds(world: World, orderId: string): void {
  const stored = world.store.orders.get(orderId) as Order;
  world.store.orders.set(orderId, Order.restore({ ...stored.snapshot(), refunds: REFUNDS }));
}

function refundCases(): void {
  it('WC «Refund in the public view»: la DUE y la DONE, sin la VOID, sin motivo, medio, notas ni personas', async () => {
    const world = setup();
    const orderId = await placed(world, 'WEB');
    withRefunds(world, orderId);

    const view = await world.useCase.execute({ orderId });

    expect(view.refunds).toEqual([
      { status: 'DUE', cents: null, at: null },
      { status: 'DONE', cents: 25000, at: DONE_AT },
    ]);
    const text = JSON.stringify(view);
    for (const secret of ['RETURN', 'EXTRA', '"QR"', 'Pagó', 'No era de ella', STAFF_ID]) {
      expect(text).not.toContain(secret);
    }
  });
}

describe('GetPublicOrderUseCase', () => {
  viewCases();
  refundCases();
  linkCodeCases();
  notPublicCases();
  readOnlyCases();
});

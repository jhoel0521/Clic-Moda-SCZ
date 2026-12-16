import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FakeCatalogPricing } from '../../testing/fake-catalog-pricing.js';
import { FakeCustomerDirectory } from '../../testing/fake-customer-directory.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { ImmediateSettleWaiter } from '../../testing/immediate-settle-waiter.js';
import { InMemoryCartsRepository } from '../../testing/in-memory-carts.repository.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { BASE_TIME, STAFF_ID } from '../../testing/order-builders.js';
import type { OrderSettings } from '../ports/order-settings.js';
import { CancelOrderUseCase } from './cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from './confirm-payment.use-case.js';
import { GetOrderUseCase } from './get-order.use-case.js';
import { PlaceOrderUseCase } from './place-order.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};
const PERSONAL_KEYS = [
  ...['phone', 'name', 'customerName', 'customerPhone', 'recipientName', 'deliveryAddress'],
];

function setup() {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock(BASE_TIME);
  const reservations = new FakeOrderReservations(clock);
  const waiter = new ImmediateSettleWaiter(orders);
  const pricing = new FakeCatalogPricing();
  const place = new PlaceOrderUseCase(
    ...[orders, new InMemoryCartsRepository(store), new FakeCustomerDirectory(), pricing],
    ...[reservations, waiter, clock, SETTINGS]
  );
  const confirm = new ConfirmPaymentUseCase(orders, reservations, waiter, clock, SETTINGS);
  const cancel = new CancelOrderUseCase(orders, reservations, clock, SETTINGS);
  const get = new GetOrderUseCase(orders, reservations);
  return { pricing, place, confirm, cancel, get };
}
type World = ReturnType<typeof setup>;

// Todas las claves de un valor, también las de sus objetos y listas anidados.
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
}

async function placed(world: World) {
  const variantId = randomUUID();
  const names = { sku: 'ZAP-38', productName: 'Zapatilla', size: '38', color: null };
  world.pricing.set({ ...names, variantId, priceCents: 35000, available: 5, published: true });
  return world.place.execute({
    ...{ source: 'STAFF', customer: { phone: '+59170000001', name: 'Ana' }, cartCode: null },
    ...{ lines: [{ variantId, units: 1 }], deliveryMode: 'DELIVERY', ref: null },
    ...{ recipientName: 'Beatriz', idempotencyKey: 'pedido-000001', createdBy: STAFF_ID },
  });
}

describe('Resultados sin datos personales', () => {
  it('OL «No personal keys in results»: crear, confirmar, cancelar y consultar', async () => {
    const world = setup();
    const created = await placed(world);
    const orderId = created.order.id;
    const confirmed = await world.confirm.execute({ orderId, confirmedBy: STAFF_ID });
    const cancelled = await world.cancel.execute({ orderId });
    const read = await world.get.execute({ orderId, onlyPaid: false });

    for (const result of [created, confirmed, cancelled, read]) {
      const keys = keysOf(result);
      expect(keys).toContain('customerId');
      expect(keys).toContain('code');
      expect(keys.filter((key) => PERSONAL_KEYS.includes(key))).toEqual([]);
    }
  });
});

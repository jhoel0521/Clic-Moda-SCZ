import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../shared/testing/fake-clock.js';
import { FakeSleep } from '../../shared/testing/fake-sleep.js';
import { catalogPricingContract, type PricingWorld } from './catalog-pricing.contract.js';
import { customerDirectoryContract } from './customer-directory.contract.js';
import { FakeCatalogPricing } from './fake-catalog-pricing.js';
import { FakeCustomerDirectory } from './fake-customer-directory.js';
import { FakeLineDescriptions } from './fake-line-descriptions.js';
import { FakeOrderReservations } from './fake-order-reservations.js';
import { ImmediateSettleWaiter } from './immediate-settle-waiter.js';
import { InMemoryCartsRepository } from './in-memory-carts.repository.js';
import { InMemoryOrdersRepository } from './in-memory-orders.repository.js';
import { InMemoryOrdersStore } from './in-memory-orders-store.js';
import {
  lineDescriptionsContract,
  type LineDescriptionsWorld,
} from './line-descriptions.contract.js';
import { snap } from './order-builders.js';
import {
  orderReservationsContract,
  type ReservationsWorld,
} from './order-reservations.contract.js';
import { settleWaiterContract, type SettleWorld } from './settle-waiter.contract.js';

function reservationsWorld(): ReservationsWorld {
  const fake = new FakeOrderReservations(new FakeClock());
  return {
    port: fake,
    seed: async (holderRef, reservations) => fake.set(holderRef, reservations),
    refOf: async (reservationId) => ({ reservationId, variantId: 'variante-1', units: 1 }),
    enqueueSale: async (reservationId) => fake.enqueueSale(reservationId),
    releasesOf: async (reservationId) => fake.releasesOf(reservationId),
  };
}

function pricingWorld(): PricingWorld {
  const fake = new FakeCatalogPricing();
  return {
    pricing: fake,
    addVariant: async (spec) => {
      const variantId = randomUUID();
      const { priceCents, onHand = 5, reserved = 0 } = spec;
      const published = (spec.variantActive ?? true) && (spec.productPublished ?? true);
      const names = { sku: `SKU-${variantId.slice(0, 8)}`, productName: 'Zapatilla', size: '38' };
      const available = onHand - reserved;
      fake.set({ ...names, variantId, color: 'Negro', priceCents, available, published });
      return variantId;
    },
  };
}

function settleWorld(): SettleWorld {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock();
  return {
    orders,
    carts: new InMemoryCartsRepository(store),
    newCustomer: async () => randomUUID(),
    newVariant: async () => randomUUID(),
    newAccount: async () => randomUUID(),
    accountOf: async (orderId) => store.accounts.get(orderId) ?? null,
    eventsOf: async () => [],
    waiter: new ImmediateSettleWaiter(orders),
    clock,
    sleep: new FakeSleep(clock),
  };
}

function descriptionsWorld(): LineDescriptionsWorld {
  const fake = new FakeLineDescriptions();
  return {
    port: fake,
    seed: async (input) => {
      const variantId = randomUUID();
      const { productName, slug, size, color } = input;
      const photos = (input.photos ?? []).map((p) => ({
        ...p,
        id: randomUUID(),
        deleted: p.deleted ?? false,
        color: p.color ?? null,
      }));
      fake.set({ variantId, productName, slug, size, color, photos });
      return variantId;
    },
  };
}

orderReservationsContract('fake en memoria', reservationsWorld);
customerDirectoryContract('fake en memoria', () => new FakeCustomerDirectory());
catalogPricingContract('fake en memoria', pricingWorld);
lineDescriptionsContract('fake en memoria', descriptionsWorld);
settleWaiterContract('fake en memoria', settleWorld);

describe('FakeOrderReservations', () => {
  it('registra cada congelamiento, bloqueo y liberación', async () => {
    const fake = new FakeOrderReservations(new FakeClock());
    const ref = { reservationId: 'res-1', variantId: 'variante-1', units: 1 };
    fake.set('pedido-a', [snap('res-1', 1, 'ACTIVE')]);

    await fake.freezeAll('pedido-a', ['res-1'], new Date(0));
    await fake.blockSales('pedido-a', [ref], new Date(1));
    await fake.releaseAll('pedido-a', [ref], new Date(2));

    expect(fake.freezes.map((call) => [call.holderRef, call.items])).toEqual([
      ['pedido-a', ['res-1']],
    ]);
    expect(fake.blocks.map((call) => call.items)).toEqual([[ref]]);
    expect(fake.releases.map((call) => call.items)).toEqual([[ref]]);
  });
});

describe('FakeOrderReservations: venta pendiente', () => {
  it('pendingSale marca la reserva y su lectura trae salePending', async () => {
    const fake = new FakeOrderReservations(new FakeClock());
    fake.set('pedido-a', [snap('res-1', 1, 'FROZEN')]);

    fake.pendingSale('res-1');

    expect((await fake.listByHolder('pedido-a')).map((row) => row.salePending)).toEqual([true]);
  });

  it('reads registra cada lectura', async () => {
    const fake = new FakeOrderReservations(new FakeClock());
    fake.set('pedido-a', [snap('res-1', 1, 'ACTIVE')]);

    await fake.listByHolder('pedido-a');
    await fake.listByHolder('pedido-b');
    await fake.listByHolder('pedido-a');

    expect(fake.reads).toEqual(['pedido-a', 'pedido-b', 'pedido-a']);
  });

  it('failFor hace lanzar a ese titular', async () => {
    const fake = new FakeOrderReservations(new FakeClock());
    fake.set('pedido-a', [snap('res-1', 1, 'ACTIVE')]);
    fake.failFor('pedido-a');

    await expect(fake.listByHolder('pedido-a')).rejects.toThrow();
    expect(await fake.listByHolder('pedido-b')).toEqual([]);
    expect(fake.reads).toEqual(['pedido-a', 'pedido-b']);
  });
});

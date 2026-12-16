import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FakeSleep } from '../../../shared/testing/fake-sleep.js';
import type { OrderSettings } from '../../application/ports/order-settings.js';
import { InMemoryCartsRepository } from '../../testing/in-memory-carts.repository.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { settleWaiterContract, type SettleWorld } from '../../testing/settle-waiter.contract.js';
import { PollingSettleWaiter } from './polling-settle-waiter.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 2, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
};

function world(): SettleWorld {
  const store = new InMemoryOrdersStore();
  const orders = new InMemoryOrdersRepository(store);
  const clock = new FakeClock();
  const sleep = new FakeSleep(clock);
  return {
    orders,
    carts: new InMemoryCartsRepository(store),
    newCustomer: async () => randomUUID(),
    newVariant: async () => randomUUID(),
    newAccount: async () => randomUUID(),
    accountOf: async (orderId) => store.accounts.get(orderId) ?? null,
    eventsOf: async () => [],
    waiter: new PollingSettleWaiter(orders, clock, SETTINGS, sleep.sleep),
    clock,
    sleep,
  };
}

settleWaiterContract('PollingSettleWaiter + fake en memoria', world);

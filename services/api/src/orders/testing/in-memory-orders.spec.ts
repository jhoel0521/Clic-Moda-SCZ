import { randomUUID } from 'node:crypto';
import { InMemoryCartsRepository } from './in-memory-carts.repository.js';
import { InMemoryOrdersRepository } from './in-memory-orders.repository.js';
import { InMemoryOrdersStore } from './in-memory-orders-store.js';
import { cartsRepositoryContract, type CartsWorld } from './carts-repository.contract.js';
import {
  ordersCreateContract,
  ordersGuardContract,
  ordersModifyContract,
} from './orders-repository.contract.js';
import {
  ordersDispatchContract,
  type HistoryWorld,
} from './orders-dispatch-repository.contract.js';
import { ordersRefundsContract } from './orders-refunds-repository.contract.js';

function cartsWorld(): CartsWorld {
  const store = new InMemoryOrdersStore();
  return {
    carts: new InMemoryCartsRepository(store),
    consume: async (code, orderId, at) => store.consume(code, orderId, at),
  };
}

function ordersWorld(): HistoryWorld {
  const store = new InMemoryOrdersStore();
  return {
    orders: new InMemoryOrdersRepository(store),
    carts: new InMemoryCartsRepository(store),
    newCustomer: async () => randomUUID(),
    newVariant: async () => randomUUID(),
    newAccount: async () => randomUUID(),
    accountOf: async (orderId) => store.accounts.get(orderId) ?? null,
    eventsOf: async (orderId) =>
      store.published
        .filter((event) => event.aggregateId === orderId)
        .map((event) => ({ type: event.type, payload: { ...event.toPayload() } })),
    logOf: async (orderId) =>
      store.deliveryLog
        .filter((entry) => entry.orderId === orderId)
        .map(({ kind, detail, by, at }) => ({ kind, detail, by, at })),
  };
}

cartsRepositoryContract('fake en memoria', cartsWorld);
ordersCreateContract('fake en memoria', ordersWorld);
ordersGuardContract('fake en memoria', ordersWorld);
ordersModifyContract('fake en memoria', ordersWorld);
ordersDispatchContract('fake en memoria', ordersWorld);
ordersRefundsContract('fake en memoria', ordersWorld);

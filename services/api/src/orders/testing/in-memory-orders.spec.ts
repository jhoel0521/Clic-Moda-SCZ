import { InMemoryCartsRepository } from './in-memory-carts.repository.js';
import { InMemoryOrdersStore } from './in-memory-orders-store.js';
import { cartsRepositoryContract, type CartsWorld } from './carts-repository.contract.js';

function cartsWorld(): CartsWorld {
  const store = new InMemoryOrdersStore();
  return {
    carts: new InMemoryCartsRepository(store),
    consume: async (code, orderId, at) => store.consume(code, orderId, at),
  };
}

cartsRepositoryContract('fake en memoria', cartsWorld);

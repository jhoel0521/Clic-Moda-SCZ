import { randomUUID } from 'node:crypto';
import { InMemorySavedCarts } from './in-memory-saved-carts.js';
import { savedCartsContract } from './saved-carts.contract.js';

savedCartsContract('fake en memoria', () => ({
  repo: new InMemorySavedCarts(),
  seedAccount: async () => randomUUID(),
}));

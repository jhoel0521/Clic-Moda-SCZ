import { randomUUID } from 'node:crypto';
import { InMemoryWishlist } from './in-memory-wishlist.js';
import { wishlistContract } from './wishlist.contract.js';

wishlistContract('fake en memoria', () => ({
  repo: new InMemoryWishlist(),
  seedAccount: async () => randomUUID(),
  seedProduct: async () => randomUUID(),
}));

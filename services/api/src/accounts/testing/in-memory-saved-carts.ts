import type { SavedCart } from '../domain/entities/saved-cart.entity.js';
import { SavedCart as Cart } from '../domain/entities/saved-cart.entity.js';
import type { SavedCartsRepository } from '../domain/saved-carts.repository.port.js';

export class InMemorySavedCarts implements SavedCartsRepository {
  private readonly carts = new Map<string, SavedCart>();

  async get(accountId: string): Promise<SavedCart> {
    return this.carts.get(accountId) ?? Cart.empty();
  }

  async put(accountId: string, cart: SavedCart): Promise<void> {
    this.carts.set(accountId, cart);
  }
}

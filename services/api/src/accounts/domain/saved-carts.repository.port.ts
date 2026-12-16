import type { SavedCart } from './entities/saved-cart.entity.js';

// Puerto de repositorio del carrito guardado: una fila por cuenta.
export interface SavedCartsRepository {
  // Vacío si la cuenta nunca guardó uno.
  get(accountId: string): Promise<SavedCart>;
  // Reemplaza el carrito entero, también por uno vacío.
  put(accountId: string, cart: SavedCart, now: Date): Promise<void>;
}

export const SAVED_CARTS_REPOSITORY = Symbol('SavedCartsRepository');

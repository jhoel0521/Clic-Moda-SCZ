import type { Cart } from '../domain/entities/cart.entity.js';
import type { CartsRepository } from '../domain/carts.repository.port.js';
import type { CartCode } from '../domain/value-objects/cart-code.vo.js';
import { InMemoryOrdersStore } from './in-memory-orders-store.js';

// Fake en memoria del puerto, sobre `InMemoryOrdersStore.carts`. El contrato garantiza que se
// comporta igual que la implementación con Postgres.
export class InMemoryCartsRepository implements CartsRepository {
  constructor(private readonly store: InMemoryOrdersStore = new InMemoryOrdersStore()) {}

  async insert(cart: Cart): Promise<boolean> {
    if (this.store.carts.has(cart.code.value)) return false;
    this.store.carts.set(cart.code.value, cart);
    return true;
  }

  // `statusAt` da EXPIRED solo si el carrito no está consumido y `expires_at <= now`.
  async purgeExpired(now: Date, limit: number): Promise<number> {
    const expired = [...this.store.carts.values()]
      .filter((cart) => cart.statusAt(now) === 'EXPIRED')
      .slice(0, limit);
    expired.forEach((cart) => this.store.carts.delete(cart.code.value));
    return expired.length;
  }

  async findByCode(code: CartCode): Promise<Cart | null> {
    return this.store.carts.get(code.value) ?? null;
  }
}

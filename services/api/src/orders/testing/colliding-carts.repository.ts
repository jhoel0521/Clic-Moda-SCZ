import type { Cart } from '../domain/entities/cart.entity.js';
import type { CartsRepository } from '../domain/carts.repository.port.js';
import type { CartCode } from '../domain/value-objects/cart-code.vo.js';

// Envuelve a otro repositorio y reporta choque de código (`insert` da false) en los primeros `n`
// intentos: así se prueba el reintento de `IssueCartUseCase` (D9).
export class CollidingCartsRepository implements CartsRepository {
  private attempts = 0;

  constructor(
    private readonly inner: CartsRepository,
    private readonly collisions: number
  ) {}

  async insert(cart: Cart): Promise<boolean> {
    this.attempts += 1;
    if (this.attempts <= this.collisions) return false;
    return this.inner.insert(cart);
  }

  purgeExpired(now: Date, limit: number): Promise<number> {
    return this.inner.purgeExpired(now, limit);
  }

  findByCode(code: CartCode): Promise<Cart | null> {
    return this.inner.findByCode(code);
  }
}

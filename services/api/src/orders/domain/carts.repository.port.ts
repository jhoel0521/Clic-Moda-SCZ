import type { Cart } from './entities/cart.entity.js';
import type { CartCode } from './value-objects/cart-code.vo.js';

// Puerto de repositorio: pertenece al dominio; la implementación vive en infrastructure/persistence.
// Consumir un código no está aquí: lo hace `OrdersRepository.create`, en la transacción del pedido (D9).
export interface CartsRepository {
  // false si el código ya existe: quien emite genera otro y reintenta.
  insert(cart: Cart): Promise<boolean>;
  // Borra hasta `limit` carritos vencidos (`expires_at <= now`) y no consumidos; devuelve cuántos.
  purgeExpired(now: Date, limit: number): Promise<number>;
  // Leer no consume.
  findByCode(code: CartCode): Promise<Cart | null>;
}

export const CARTS_REPOSITORY = Symbol('CartsRepository');

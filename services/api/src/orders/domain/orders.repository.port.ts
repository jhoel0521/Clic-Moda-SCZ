import type { Order } from './entities/order.entity.js';
import type { CartCode } from './value-objects/cart-code.vo.js';
import type { OrderLinkCode } from './value-objects/order-link-code.vo.js';

// Lo que `create` comprueba bajo su candado, en este orden (D8): la clave de idempotencia, el tope de
// pares por teléfono (nulo para el origen `STAFF`), el tope de pares de la cuenta (si el pedido es de una),
// el tope global de la web y el código del carrito (si lo hay).
export interface CreateGuard {
  idempotency: { key: string; requestHash: string };
  pairLimit: number | null;
  // La cuenta dueña del pedido y su tope de pares apartados (D11); nulo sin cuenta. El pedido se inserta
  // con su `account_id`.
  account: { id: string; pairLimit: number } | null;
  // Tope global de pares apartados sin pago por pedidos WEB (D4); nulo si no se revisa.
  webHoldLimit: number | null;
  cartCode: CartCode | null;
}

// Puerto de repositorio: pertenece al dominio; la implementación vive en infrastructure/persistence.
export interface OrdersRepository {
  // Una sola transacción. `replayed` es true si la clave ya existía con el mismo contenido: devuelve
  // el pedido original sin crear nada. Con otro contenido lanza `OrderIdempotencyConflictError`.
  create(order: Order, guard: CreateGuard, now: Date): Promise<{ order: Order; replayed: boolean }>;
  // Sin la clave da null; con la misma huella, el pedido; con otra, lanza `OrderIdempotencyConflictError`.
  // La huella no es parte de `Order`: la guarda y la compara el repositorio, como en `create`.
  findByIdempotencyKey(key: string, requestHash: string): Promise<Order | null>;
  // Bloquea la fila, llama a `fn` (pura), guarda el pedido, publica sus eventos en la misma
  // transacción y devuelve el pedido y lo que `fn` devolvió. Sin pedido, `OrderNotFoundError`.
  modify<T>(id: string, fn: (order: Order) => T, now: Date): Promise<{ order: Order; result: T }>;
  findById(id: string): Promise<Order | null>;
  // Por la reserva vigente de una línea (`order_lines.reservation_id` es único).
  findIdByReservationId(reservationId: string): Promise<string | null>;
  // Por el código de enlace (único); null si ningún pedido lo tiene.
  findIdByLinkCode(code: OrderLinkCode): Promise<string | null>;
  // Ids de pedidos RESERVING, RESERVED o CONFIRMING mayores que `afterId`, por id ascendente.
  findForReconciliation(afterId: string | null, limit: number): Promise<string[]>;
}

export const ORDERS_REPOSITORY = Symbol('OrdersRepository');

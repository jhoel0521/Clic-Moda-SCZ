import { Cart } from '../domain/entities/cart.entity.js';
import type { Order } from '../domain/entities/order.entity.js';
import type { OrderEvent } from '../domain/events/order-events.js';
import type { CartCode } from '../domain/value-objects/cart-code.vo.js';

// Estado compartido de los fakes en memoria de pedidos: el repositorio de pedidos y el de carritos
// ven los mismos datos, igual que con una sola base de datos.
export class InMemoryOrdersStore {
  readonly orders = new Map<string, Order>();
  readonly carts = new Map<string, Cart>();
  // Eventos que el repositorio habría guardado en el outbox.
  readonly published: OrderEvent[] = [];
  // La cuenta de cada pedido creado con una (`orders.account_id`).
  readonly accounts = new Map<string, string>();
  // Pedido y huella de contenido de cada clave de idempotencia.
  readonly idempotency = new Map<string, { orderId: string; requestHash: string }>();
  private counter = 0;

  nextNumber(): number {
    this.counter += 1;
    return this.counter;
  }

  // Marca el carrito como consumido por el pedido; no revisa nada.
  consume(code: CartCode, orderId: string, at: Date): void {
    const cart = this.carts.get(code.value);
    if (!cart) return;
    const { lines, ref, expiresAt, createdAt } = cart;
    const props = { code, lines, ref, expiresAt, createdAt, consumedAt: at, orderId };
    this.carts.set(code.value, Cart.restore(props));
  }
}

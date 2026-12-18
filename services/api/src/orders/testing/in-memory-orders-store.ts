import { Cart } from '../domain/entities/cart.entity.js';
import type { Order } from '../domain/entities/order.entity.js';
import type { DeliveryLogEntry } from '../domain/entities/order-reconcile.js';
import type { OrderEvent } from '../domain/events/order-events.js';
import type { CartCode } from '../domain/value-objects/cart-code.vo.js';

// Una anotación del historial de entrega guardada, con el pedido al que pertenece.
export interface StoredLogEntry extends DeliveryLogEntry {
  orderId: string;
}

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
  // El historial de entrega (`order_delivery_log`), en el orden en que se guardó: ese orden hace de `id`.
  readonly deliveryLog: StoredLogEntry[] = [];
  // El nombre de cada persona del personal (`users`): el lector del historial lo une; sin ella, «Personal».
  readonly staffNames = new Map<string, string>();
  private counter = 0;

  nextNumber(): number {
    this.counter += 1;
    return this.counter;
  }

  // Quita el historial de un pedido, como la cascada de la base cuando se borra el pedido.
  dropLog(orderId: string): void {
    const kept = this.deliveryLog.filter((entry) => entry.orderId !== orderId);
    this.deliveryLog.splice(0, this.deliveryLog.length, ...kept);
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

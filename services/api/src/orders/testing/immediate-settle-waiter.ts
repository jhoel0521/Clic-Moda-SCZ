import type { SettleWaiterPort } from '../application/ports/settle-waiter.port.js';
import type { Order } from '../domain/entities/order.entity.js';
import { OrderNotFoundError } from '../domain/errors/order.errors.js';
import type { OrdersRepository } from '../domain/orders.repository.port.js';

// Fake del puerto: lee el pedido una vez y lo devuelve sin esperar, así la aplicación se prueba sin
// temporizadores reales (D7). No mira la condición ni el plazo.
export class ImmediateSettleWaiter implements SettleWaiterPort {
  constructor(private readonly orders: OrdersRepository) {}

  async waitUntil(orderId: string): Promise<Order> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new OrderNotFoundError();
    return order;
  }
}

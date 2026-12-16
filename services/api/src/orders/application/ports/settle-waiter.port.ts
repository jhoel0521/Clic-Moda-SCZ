import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';

// Espera a que un pedido salga de un estado de tránsito (D7). Lee el pedido, y si `settled` da true
// o se cumplió el plazo, lo devuelve; el pedido que vuelve puede seguir en tránsito.
export interface SettleWaiterPort {
  waitUntil(
    orderId: string,
    settled: (status: OrderStatus) => boolean,
    timeoutMs: number
  ): Promise<Order>;
}

export const SETTLE_WAITER = Symbol('SettleWaiterPort');

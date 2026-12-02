import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import { SLEEP, type Sleep } from '../../../shared/infrastructure/clock/sleep.js';
import { ORDER_SETTINGS, type OrderSettings } from '../../application/ports/order-settings.js';
import type { SettleWaiterPort } from '../../application/ports/settle-waiter.port.js';
import type { Order } from '../../domain/entities/order.entity.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';

// Espera sondeando la fila del pedido (D7 «Cómo espera `PollingSettleWaiter`»): lee, y si el pedido
// se asentó o se cumplió el plazo lo devuelve; si no, pide a `SLEEP` una pausa y vuelve a leer.
@Injectable()
export class PollingSettleWaiter implements SettleWaiterPort {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(ORDER_SETTINGS) private readonly settings: OrderSettings,
    @Inject(SLEEP) private readonly sleep: Sleep
  ) {}

  async waitUntil(
    orderId: string,
    settled: (status: OrderStatus) => boolean,
    timeoutMs: number
  ): Promise<Order> {
    const deadline = this.clock.now().getTime() + timeoutMs;
    for (;;) {
      const order = await this.orders.findById(orderId);
      if (!order) throw new OrderNotFoundError();
      if (settled(order.status) || this.clock.now().getTime() >= deadline) return order;
      await this.sleep(this.settings.settlePollMs);
    }
  }
}

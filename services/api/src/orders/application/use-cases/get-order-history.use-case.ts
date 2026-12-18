import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import {
  ORDER_HISTORY_READER,
  type OrderHistoryReader,
} from '../../domain/order-history.reader.port.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { OrderHistoryQuery, OrderHistoryResult } from '../dtos/dispatch.dtos.js';
import { isOrderId } from './reconcile-order.use-case.js';

// El historial de entrega de un pedido (D2): el pago y cada cambio, del más nuevo al más viejo. Un id que no
// es uuid, uno que no existe o, para Despacho, un pedido que no está `PAID`, dan el mismo 404.
@Injectable()
export class GetOrderHistoryUseCase implements UseCase<OrderHistoryQuery, OrderHistoryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_HISTORY_READER) private readonly history: OrderHistoryReader
  ) {}

  async execute(query: OrderHistoryQuery): Promise<OrderHistoryResult> {
    if (!isOrderId(query.orderId)) throw new OrderNotFoundError();
    const order = await this.orders.findById(query.orderId);
    if (!order || (query.onlyPaid && order.status !== 'PAID')) throw new OrderNotFoundError();
    return { items: await this.history.read(order.id) };
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { toOrderResult, type GetOrderQuery, type OrderResult } from '../dtos/order.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { isOrderId } from './reconcile-order.use-case.js';

// Consulta un pedido con el estado real de sus reservas. Un id que no es uuid, un pedido que no existe
// o, con `onlyPaid`, uno que no está PAID dan el mismo `OrderNotFoundError` (D11).
@Injectable()
export class GetOrderUseCase implements UseCase<GetOrderQuery, OrderResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort
  ) {}

  async execute(query: GetOrderQuery): Promise<OrderResult> {
    if (!isOrderId(query.orderId)) throw new OrderNotFoundError();
    const order = await this.orders.findById(query.orderId);
    if (!order) throw new OrderNotFoundError();
    if (query.onlyPaid && order.status !== 'PAID') throw new OrderNotFoundError();
    const snapshots = await this.reservations.listByHolder(order.id);
    return toOrderResult(order, snapshots);
  }
}

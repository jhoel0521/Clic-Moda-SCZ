import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { toOrderResult } from '../dtos/order.dtos.js';
import type { PublicOrderResult } from '../dtos/public-order.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { toPublicOrder } from '../support/public-order.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { isOrderId } from './reconcile-order.use-case.js';

// Lee un pedido web para quien tiene su enlace (D5). Un id que no es uuid, un pedido que no existe o uno
// que no es `WEB` dan el mismo `OrderNotFoundError`, sin leer reservas ni descripciones. No escribe nada.
@Injectable()
export class GetPublicOrderUseCase implements UseCase<
  { readonly orderId: string },
  PublicOrderResult
> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    private readonly describeLines: DescribeOrderLinesUseCase
  ) {}

  async execute(query: { readonly orderId: string }): Promise<PublicOrderResult> {
    if (!isOrderId(query.orderId)) throw new OrderNotFoundError();
    const order = await this.orders.findById(query.orderId);
    if (!order || order.source !== 'WEB') throw new OrderNotFoundError();
    const snapshots = await this.reservations.listByHolder(order.id);
    const result = toOrderResult(order, snapshots);
    return toPublicOrder(result, await this.describeLines.execute(result.lines));
  }
}

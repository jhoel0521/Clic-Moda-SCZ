import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { findWebOrder } from '../support/find-web-order.js';

// El id de un pedido `WEB` que se puede mirar, por su id o su código de enlace (D5). La ruta de avisos
// lo usa para elegir el tema y no lee reservas ni descripciones. Lo que no se puede mirar da
// `OrderNotFoundError`, igual en todos los casos.
@Injectable()
export class FindPublicOrderIdUseCase implements UseCase<
  { readonly orderId: string },
  { readonly id: string }
> {
  constructor(@Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository) {}

  async execute(query: { readonly orderId: string }): Promise<{ readonly id: string }> {
    const order = await findWebOrder(this.orders, query.orderId);
    if (!order) throw new OrderNotFoundError();
    return { id: order.id };
  }
}

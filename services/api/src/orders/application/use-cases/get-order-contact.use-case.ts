import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { OrderContact } from '../dtos/order.dtos.js';
import {
  CUSTOMER_DIRECTORY,
  type CustomerDirectoryPort,
} from '../ports/customer-directory.port.js';
import { dispatchDataOf } from '../support/dispatch-data.js';
import { isOrderId } from './reconcile-order.use-case.js';

// El contacto de un pedido (D7 «Resultados sin datos personales»): el teléfono y el nombre de la clienta,
// del registro de clientas, y lo que el pedido guarda solo para el personal (quien recibe, su teléfono, la
// dirección de entrega y la ciudad, la nota, el seguimiento, el problema, el cierre y las devoluciones, sin
// su `lastKey`). Los demás casos de uso no los devuelven; `DescribeStaffOrderUseCase` los suma a la
// respuesta.
@Injectable()
export class GetOrderContactUseCase implements UseCase<string, OrderContact> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(CUSTOMER_DIRECTORY) private readonly directory: CustomerDirectoryPort
  ) {}

  async execute(orderId: string): Promise<OrderContact> {
    // Un id que no es uuid no llega al repositorio (D11).
    if (!isOrderId(orderId)) throw new OrderNotFoundError();
    const order = await this.orders.findById(orderId);
    if (!order) throw new OrderNotFoundError();
    const customer = await this.directory.find(order.customerId);
    // `orders.customer_id` tiene clave foránea: una clienta ausente es un fallo, no un 404.
    if (!customer) throw new Error(`La clienta ${order.customerId} del pedido no existe`);
    const { phone: customerPhone, name: customerName } = customer;
    return { customerPhone, customerName, dispatch: dispatchDataOf(order) };
  }
}

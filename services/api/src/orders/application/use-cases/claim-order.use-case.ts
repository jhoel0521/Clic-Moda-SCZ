import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import {
  ORDER_ACCOUNT_LINKS,
  type OrderAccountLinksPort,
} from '../../domain/order-account-links.port.js';
import type { ClaimOrderCommand, ClaimOrderResult } from '../dtos/account-order.dtos.js';
import { isOrderId } from './reconcile-order.use-case.js';

// Reclama un pedido `WEB` sin cuenta (o ya de esta) para la cuenta con sesión (D11). Un id que no es
// uuid, un pedido que no existe, `STAFF` o de otra cuenta dan el mismo `OrderNotFoundError`.
@Injectable()
export class ClaimOrderUseCase implements UseCase<ClaimOrderCommand, ClaimOrderResult> {
  constructor(@Inject(ORDER_ACCOUNT_LINKS) private readonly links: OrderAccountLinksPort) {}

  async execute(command: ClaimOrderCommand): Promise<ClaimOrderResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const linked = await this.links.link(command.orderId, command.accountId);
    if (!linked) throw new OrderNotFoundError();
    return { orderId: command.orderId };
  }
}

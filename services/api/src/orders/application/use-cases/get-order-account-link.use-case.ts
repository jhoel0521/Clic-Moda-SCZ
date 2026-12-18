import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  ORDER_ACCOUNT_LINKS,
  type OrderAccountLinksPort,
} from '../../domain/order-account-links.port.js';
import type {
  GetOrderAccountLinkQuery,
  OrderAccountLinkResult,
} from '../dtos/account-order.dtos.js';
import { isOrderId } from './reconcile-order.use-case.js';

// Dice si un pedido se puede agregar a la cuenta con sesión (D11). Solo mira: no cambia nada ni dice de
// quién es un pedido ajeno. Un id que no es uuid no llega al puerto y da `NONE`, igual que un pedido que
// no existe, uno `STAFF` o uno de otra cuenta.
@Injectable()
export class GetOrderAccountLinkUseCase implements UseCase<
  GetOrderAccountLinkQuery,
  OrderAccountLinkResult
> {
  constructor(@Inject(ORDER_ACCOUNT_LINKS) private readonly links: OrderAccountLinksPort) {}

  async execute(query: GetOrderAccountLinkQuery): Promise<OrderAccountLinkResult> {
    if (!isOrderId(query.orderId)) return { link: 'NONE' };
    return { link: await this.links.linkStateOf(query.orderId, query.accountId) };
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  ORDER_ACCOUNT_LINKS,
  type OrderAccountLinksPort,
} from '../../domain/order-account-links.port.js';
import type { LinkWebOrdersByPhoneCommand } from '../dtos/account-order.dtos.js';

// Enlaza a la cuenta los pedidos `WEB` sin cuenta hechos con un teléfono (D5, D11) y devuelve cuántos.
// No mueve pedidos de otra cuenta ni `STAFF`. Lo llama `accounts` después de validar el WhatsApp.
@Injectable()
export class LinkWebOrdersByPhoneUseCase implements UseCase<LinkWebOrdersByPhoneCommand, number> {
  constructor(@Inject(ORDER_ACCOUNT_LINKS) private readonly links: OrderAccountLinksPort) {}

  execute(command: LinkWebOrdersByPhoneCommand): Promise<number> {
    return this.links.linkByPhone(command.accountId, command.phone);
  }
}

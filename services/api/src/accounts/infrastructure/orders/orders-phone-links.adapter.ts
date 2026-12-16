import { Injectable } from '@nestjs/common';
import { LinkWebOrdersByPhoneUseCase } from '../../../orders/application/use-cases/link-web-orders-by-phone.use-case.js';
import type { PhoneOrdersPort } from '../../application/ports/phone-orders.port.js';

// Adaptador del puerto sobre un caso de uso de `orders` (D5). Es la única importación de `orders`
// que permite `accounts`; `orders` no importa nada de `accounts`.
@Injectable()
export class OrdersPhoneLinks implements PhoneOrdersPort {
  constructor(private readonly linkByPhone: LinkWebOrdersByPhoneUseCase) {}

  linkWebOrders(accountId: string, phone: string): Promise<number> {
    return this.linkByPhone.execute({ accountId, phone });
  }
}

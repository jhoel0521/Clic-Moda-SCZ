import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import type { CheckoutRulesResult } from '../dtos/web-order.dtos.js';
import { ORDER_SETTINGS, type OrderSettings } from '../ports/order-settings.js';

// Las reglas de compra públicas, tomadas de la configuración (D6).
@Injectable()
export class GetCheckoutRulesUseCase implements UseCase<void, CheckoutRulesResult> {
  constructor(@Inject(ORDER_SETTINGS) private readonly settings: OrderSettings) {}

  async execute(): Promise<CheckoutRulesResult> {
    const { maxPairsPerCustomer, cartMaxLines, holdSeconds } = this.settings;
    return { maxPairs: maxPairsPerCustomer, maxLines: cartMaxLines, holdSeconds };
  }
}

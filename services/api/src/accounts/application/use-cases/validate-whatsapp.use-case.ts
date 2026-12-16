import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import {
  AccountNotFoundError,
  AccountWithoutPhoneError,
} from '../../domain/errors/account.errors.js';
import {
  type ValidateWhatsAppCommand,
  type ValidateWhatsAppResult,
  toStaffAccountResult,
} from '../dtos/account.dtos.js';
import { PHONE_ORDERS, type PhoneOrdersPort } from '../ports/phone-orders.port.js';

// Valida el WhatsApp a mano y después enlaza a la cuenta los pedidos de ese número. Repetirlo
// con la misma cuenta y el mismo número responde igual y vuelve a correr el enlace.
@Injectable()
export class ValidateWhatsAppUseCase implements UseCase<
  ValidateWhatsAppCommand,
  ValidateWhatsAppResult
> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(PHONE_ORDERS) private readonly orders: PhoneOrdersPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: ValidateWhatsAppCommand): Promise<ValidateWhatsAppResult> {
    const account = await this.accounts.findById(command.accountId);
    if (!account) throw new AccountNotFoundError();
    if (!account.phone) throw new AccountWithoutPhoneError();
    const validated = await this.accounts.validatePhone(account.id, {
      by: command.by,
      now: this.clock.now(),
    });
    if (!validated?.phone) throw new AccountNotFoundError();
    const linkedOrders = await this.orders.linkWebOrders(validated.id, validated.phone.value);
    return { account: toStaffAccountResult(validated), linkedOrders };
  }
}

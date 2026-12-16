import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { CustomerAccount } from '../../domain/entities/customer-account.entity.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import { InvalidCredentialsError } from '../../domain/errors/account.errors.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import {
  type AccountResult,
  type SignInCustomerCommand,
  toAccountResult,
} from '../dtos/account.dtos.js';
import {
  CUSTOMER_PASSWORD_HASHER,
  type CustomerPasswordHasherPort,
} from '../ports/customer-password-hasher.port.js';

// Entra con correo y contraseña. Correo sin cuenta, cuenta sin contraseña y contraseña errada dan
// el MISMO error; el hasher corre siempre (con `null` si no hay hash) para igualar los tiempos.
// NO abre la sesión: lo hace el controlador.
@Injectable()
export class SignInCustomerUseCase implements UseCase<SignInCustomerCommand, AccountResult> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(CUSTOMER_PASSWORD_HASHER) private readonly hasher: CustomerPasswordHasherPort
  ) {}

  async execute(command: SignInCustomerCommand): Promise<AccountResult> {
    const account = await this.find(command.email);
    const matches = await this.hasher.verify(command.password, account?.passwordHash ?? null);
    if (!account || !account.hasPassword || !matches) throw new InvalidCredentialsError();
    return toAccountResult(account);
  }

  private async find(raw: string): Promise<CustomerAccount | null> {
    try {
      return await this.accounts.findByEmail(AccountEmail.of(raw));
    } catch (error) {
      if (error instanceof FieldValidationError) return null;
      throw error;
    }
  }
}

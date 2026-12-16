import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import { EMAIL_TAKEN_MESSAGE, EmailTakenError } from '../../domain/errors/account.errors.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { PlainPassword } from '../../domain/value-objects/plain-password.vo.js';
import {
  type AccountResult,
  type SignUpCustomerCommand,
  toAccountResult,
} from '../dtos/account.dtos.js';
import {
  CUSTOMER_PASSWORD_HASHER,
  type CustomerPasswordHasherPort,
} from '../ports/customer-password-hasher.port.js';
import { FieldIssues } from '../support/field-issues.js';

// Crea la cuenta con correo y contraseña. NO abre la sesión: lo hace el controlador.
@Injectable()
export class SignUpCustomerUseCase implements UseCase<SignUpCustomerCommand, AccountResult> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(CUSTOMER_PASSWORD_HASHER) private readonly hasher: CustomerPasswordHasherPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SignUpCustomerCommand): Promise<AccountResult> {
    const issues = new FieldIssues();
    const email = issues.take(() => AccountEmail.of(command.email));
    const password = issues.take(() => PlainPassword.of(command.password));
    issues.throwIfAny();
    const passwordHash = await this.hasher.hash((password as PlainPassword).value);
    try {
      const input = { email: email as AccountEmail, passwordHash, now: this.clock.now() };
      return toAccountResult(await this.accounts.create(input));
    } catch (error) {
      if (!(error instanceof EmailTakenError)) throw error;
      throw new FieldValidationError([{ field: 'email', message: EMAIL_TAKEN_MESSAGE }]);
    }
  }
}

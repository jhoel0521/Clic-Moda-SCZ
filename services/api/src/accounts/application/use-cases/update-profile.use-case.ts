import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
  type ProfileChanges,
} from '../../domain/customer-accounts.repository.port.js';
import { AccountNotFoundError } from '../../domain/errors/account.errors.js';
import { AccountName } from '../../domain/value-objects/account-name.vo.js';
import { AccountPhone } from '../../domain/value-objects/account-phone.vo.js';
import {
  type AccountResult,
  type UpdateProfileCommand,
  toAccountResult,
} from '../dtos/account.dtos.js';
import { FieldIssues } from '../support/field-issues.js';

// Guarda nombre y WhatsApp. Cambiar el número quita su validación y los enlaces sin usar (lo hace
// el repositorio). Los campos inválidos se devuelven juntos y no se guarda nada.
@Injectable()
export class UpdateProfileUseCase implements UseCase<UpdateProfileCommand, AccountResult> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: UpdateProfileCommand): Promise<AccountResult> {
    const issues = new FieldIssues();
    const changes: ProfileChanges = {};
    if (command.name !== undefined) {
      const name = issues.take(() => AccountName.of(command.name as string));
      if (name) changes.name = name;
    }
    if (command.phone !== undefined) {
      const phone = issues.take(() => AccountPhone.of(command.phone as string));
      if (phone) changes.phone = phone;
    }
    issues.throwIfAny();
    const updated = await this.accounts.updateProfile(command.accountId, changes, this.clock.now());
    if (!updated) throw new AccountNotFoundError();
    return toAccountResult(updated);
  }
}

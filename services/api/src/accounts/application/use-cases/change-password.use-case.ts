import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import { AccountNotFoundError } from '../../domain/errors/account.errors.js';
import { PlainPassword } from '../../domain/value-objects/plain-password.vo.js';
import {
  type AccountResult,
  type ChangePasswordCommand,
  toAccountResult,
} from '../dtos/account.dtos.js';
import {
  CUSTOMER_PASSWORD_HASHER,
  type CustomerPasswordHasherPort,
} from '../ports/customer-password-hasher.port.js';
import { CUSTOMER_SESSIONS, type CustomerSessionsPort } from '../ports/customer-sessions.port.js';

const issue = (message: string): FieldValidationError =>
  new FieldValidationError([{ field: 'currentPassword', message }]);

// Cambia la contraseña con la actual. La sesión de este navegador se renueva (otro id y otra
// cookie) y las demás se cierran.
@Injectable()
export class ChangePasswordUseCase implements UseCase<ChangePasswordCommand, AccountResult> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(CUSTOMER_PASSWORD_HASHER) private readonly hasher: CustomerPasswordHasherPort,
    @Inject(CUSTOMER_SESSIONS) private readonly sessions: CustomerSessionsPort
  ) {}

  async execute(command: ChangePasswordCommand): Promise<AccountResult> {
    const account = await this.accounts.findById(command.accountId);
    if (!account) throw new AccountNotFoundError();
    if (!account.passwordHash) {
      throw issue('Tu cuenta entra con Google y no tiene contraseña');
    }
    if (!(await this.hasher.verify(command.currentPassword, account.passwordHash))) {
      throw issue('La contraseña actual no coincide');
    }
    const next = PlainPassword.of(command.newPassword, 'newPassword');
    await this.accounts.setPasswordHash(account.id, await this.hasher.hash(next.value));
    const fresh = await this.sessions.rotateCurrent();
    if (fresh) await this.sessions.closeOthers(account.id, fresh);
    else await this.sessions.closeAll(account.id);
    return toAccountResult(account);
  }
}

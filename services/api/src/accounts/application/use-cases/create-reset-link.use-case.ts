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
  PASSWORD_RESETS_REPOSITORY,
  type PasswordResetsRepository,
} from '../../domain/password-resets.repository.port.js';
import type { CreateResetLinkCommand, ResetLinkResult } from '../dtos/account.dtos.js';
import { ACCOUNTS_SETTINGS, type AccountsSettings } from '../ports/accounts-settings.js';
import { RESET_TOKENS, type ResetTokensPort } from '../ports/reset-tokens.port.js';

// Vida de un enlace: 60 minutos.
export const RESET_LINK_TTL_MS = 60 * 60 * 1000;

// El equipo crea un enlace de un solo uso. La cuenta debe tener WhatsApp (validado o no) porque el
// enlace se manda solo a ese número. El token no se escribe en ningún registro.
@Injectable()
export class CreateResetLinkUseCase implements UseCase<CreateResetLinkCommand, ResetLinkResult> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(PASSWORD_RESETS_REPOSITORY) private readonly resets: PasswordResetsRepository,
    @Inject(RESET_TOKENS) private readonly tokens: ResetTokensPort,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(ACCOUNTS_SETTINGS) private readonly settings: AccountsSettings
  ) {}

  async execute(command: CreateResetLinkCommand): Promise<ResetLinkResult> {
    const account = await this.accounts.findById(command.accountId);
    if (!account) throw new AccountNotFoundError();
    if (!account.phone) throw new AccountWithoutPhoneError();
    const { token, hash } = this.tokens.generate();
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + RESET_LINK_TTL_MS);
    const issue = { accountId: account.id, tokenHash: hash, createdBy: command.createdBy };
    await this.resets.issue({ ...issue, expiresAt, now });
    const base = this.settings.shopPublicUrl.replace(/\/+$/, '');
    return {
      url: `${base}/cuenta/nueva-clave?t=${token}`,
      expiresAt,
      email: account.email.value,
      name: account.name?.value ?? null,
      phone: account.phone.value,
    };
  }
}

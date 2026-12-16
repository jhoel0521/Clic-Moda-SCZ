import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { CustomerAccount } from '../../domain/entities/customer-account.entity.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../domain/customer-accounts.repository.port.js';
import { EmailTakenError } from '../../domain/errors/account.errors.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { AccountName } from '../../domain/value-objects/account-name.vo.js';
import { type AccountResult, toAccountResult } from '../dtos/account.dtos.js';

export interface SignInWithGoogleCommand {
  readonly subject: string;
  readonly email: string;
  readonly name?: string | null;
}

// Entra con Google (D4): por identificador, y si no, por correo. Devuelve la cuenta, o `null` si el
// correo ya pertenece a otro Google (el paquete responde 403). NO abre la sesión.
@Injectable()
export class SignInWithGoogleUseCase implements UseCase<
  SignInWithGoogleCommand,
  AccountResult | null
> {
  constructor(
    @Inject(CUSTOMER_ACCOUNTS_REPOSITORY) private readonly accounts: CustomerAccountsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SignInWithGoogleCommand): Promise<AccountResult | null> {
    const email = this.emailOf(command.email);
    if (!email) return null;
    const known = await this.accounts.findByGoogleSubject(command.subject);
    const account = known ?? (await this.byEmail(email, command));
    return account ? toAccountResult(account) : null;
  }

  private emailOf(raw: string): AccountEmail | null {
    try {
      return AccountEmail.of(raw);
    } catch (error) {
      if (error instanceof FieldValidationError) return null;
      throw error;
    }
  }

  private async byEmail(
    email: AccountEmail,
    command: SignInWithGoogleCommand
  ): Promise<CustomerAccount | null> {
    const existing = await this.accounts.findByEmail(email);
    if (!existing) return this.create(email, command);
    if (existing.googleSubject && existing.googleSubject !== command.subject) return null;
    if (existing.emailVerified) return this.accounts.attachGoogle(existing.id, command.subject);
    return this.accounts.takeOverForGoogle(existing.id, command.subject, this.clock.now());
  }

  // Dos primeras entradas a la vez: la que pierde relee y abre la cuenta que quedó.
  private async create(
    email: AccountEmail,
    command: SignInWithGoogleCommand
  ): Promise<CustomerAccount | null> {
    const input = { email, name: this.nameOf(command.name), subject: command.subject };
    try {
      return await this.accounts.createFromGoogle({ ...input, now: this.clock.now() });
    } catch (error) {
      if (!(error instanceof EmailTakenError)) throw error;
      const bySubject = await this.accounts.findByGoogleSubject(command.subject);
      if (bySubject) return bySubject;
      const byEmail = await this.accounts.findByEmail(email);
      return byEmail?.googleSubject === command.subject ? byEmail : null;
    }
  }

  // El nombre de Google recortado a 80; nulo si viene vacío.
  private nameOf(raw: string | null | undefined): AccountName | null {
    const trimmed = (raw ?? '').trim().slice(0, 80).trim();
    return trimmed ? AccountName.of(trimmed) : null;
  }
}

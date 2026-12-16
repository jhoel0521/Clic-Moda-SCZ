import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { ResetLinkInvalidError } from '../../domain/errors/account.errors.js';
import {
  PASSWORD_RESETS_REPOSITORY,
  type PasswordResetsRepository,
} from '../../domain/password-resets.repository.port.js';
import { PlainPassword } from '../../domain/value-objects/plain-password.vo.js';
import type { UseResetLinkCommand } from '../dtos/account.dtos.js';
import {
  CUSTOMER_PASSWORD_HASHER,
  type CustomerPasswordHasherPort,
} from '../ports/customer-password-hasher.port.js';
import { RESET_TOKENS, type ResetTokensPort } from '../ports/reset-tokens.port.js';

// La clienta usa el enlace: pone o reemplaza su contraseña y se cierran sus sesiones. Valida la
// contraseña primero: un 422 no gasta el enlace. Token desconocido, usado o vencido: 404.
@Injectable()
export class UseResetLinkUseCase implements UseCase<UseResetLinkCommand, void> {
  constructor(
    @Inject(PASSWORD_RESETS_REPOSITORY) private readonly resets: PasswordResetsRepository,
    @Inject(CUSTOMER_PASSWORD_HASHER) private readonly hasher: CustomerPasswordHasherPort,
    @Inject(RESET_TOKENS) private readonly tokens: ResetTokensPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: UseResetLinkCommand): Promise<void> {
    const password = PlainPassword.of(command.password);
    const consumed = await this.resets.consume({
      tokenHash: this.tokens.hash(command.token),
      passwordHash: await this.hasher.hash(password.value),
      now: this.clock.now(),
    });
    if (consumed === null) throw new ResetLinkInvalidError();
  }
}

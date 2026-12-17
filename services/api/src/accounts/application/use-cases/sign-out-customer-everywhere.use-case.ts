import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { CUSTOMER_SESSIONS, type CustomerSessionsPort } from '../ports/customer-sessions.port.js';

export interface SignOutCustomerEverywhereCommand {
  readonly accountId: string;
}

// Cierra todas las sesiones de la cuenta (D14): primero todas, y después la de este navegador, que
// limpia su cookie. Sirve igual a una cuenta que entra con Google y no tiene contraseña.
@Injectable()
export class SignOutCustomerEverywhereUseCase implements UseCase<
  SignOutCustomerEverywhereCommand,
  void
> {
  constructor(@Inject(CUSTOMER_SESSIONS) private readonly sessions: CustomerSessionsPort) {}

  async execute(command: SignOutCustomerEverywhereCommand): Promise<void> {
    await this.sessions.closeAll(command.accountId);
    await this.sessions.closeCurrent();
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { CUSTOMER_SESSIONS, type CustomerSessionsPort } from '../ports/customer-sessions.port.js';

// Cierra la sesión de este navegador; sin sesión no hace nada.
@Injectable()
export class SignOutCustomerUseCase implements UseCase<void, void> {
  constructor(@Inject(CUSTOMER_SESSIONS) private readonly sessions: CustomerSessionsPort) {}

  async execute(): Promise<void> {
    await this.sessions.closeCurrent();
  }
}

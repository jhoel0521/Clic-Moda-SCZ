import { SessionService, SignInService } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import type { CustomerSessionsPort } from '../../application/ports/customer-sessions.port.js';

// Adaptador del puerto sobre `SignInService` y `SessionService` del paquete. Dentro de una petición
// pone y lee la cookie `clic_customer_sid`; fuera de una, `signIn` no pone cookie, `rotateSession`
// da `null` y `signOut` no hace nada.
@Injectable()
export class PackageCustomerSessions implements CustomerSessionsPort {
  constructor(
    private readonly signIn: SignInService,
    private readonly sessions: SessionService
  ) {}

  async open(accountId: string): Promise<void> {
    await this.signIn.signIn(accountId, { method: 'password' });
  }

  async rotateCurrent(): Promise<string | null> {
    const issued = await this.signIn.rotateSession();
    return issued?.session.id ?? null;
  }

  async closeCurrent(): Promise<void> {
    await this.signIn.signOut();
  }

  async closeOthers(accountId: string, exceptSessionId: string): Promise<void> {
    await this.sessions.revokeAll(accountId, { except: exceptSessionId });
  }

  async closeAll(accountId: string): Promise<void> {
    await this.sessions.revokeAll(accountId);
  }
}

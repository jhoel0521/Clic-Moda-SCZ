import { randomUUID } from 'node:crypto';
import type { CustomerSessionsPort } from '../application/ports/customer-sessions.port.js';

// Fake en memoria: lleva la sesión actual del «navegador» y las sesiones vivas de cada cuenta.
export class FakeCustomerSessions implements CustomerSessionsPort {
  private readonly sessions = new Map<string, string>();
  private current: string | null = null;

  async open(accountId: string): Promise<void> {
    if (this.current) this.sessions.delete(this.current);
    this.current = randomUUID();
    this.sessions.set(this.current, accountId);
  }

  // Una sesión de la cuenta en otro navegador: no es la actual de este.
  openElsewhere(accountId: string): string {
    const id = randomUUID();
    this.sessions.set(id, accountId);
    return id;
  }

  async rotateCurrent(): Promise<string | null> {
    if (!this.current || !this.sessions.has(this.current)) return null;
    const account = this.sessions.get(this.current) as string;
    this.sessions.delete(this.current);
    this.current = randomUUID();
    this.sessions.set(this.current, account);
    return this.current;
  }

  async closeCurrent(): Promise<void> {
    if (this.current) this.sessions.delete(this.current);
    this.current = null;
  }

  async closeOthers(accountId: string, exceptSessionId: string): Promise<void> {
    for (const [id, owner] of this.sessions) {
      if (owner === accountId && id !== exceptSessionId) this.sessions.delete(id);
    }
  }

  async closeAll(accountId: string): Promise<void> {
    await this.closeOthers(accountId, '');
  }

  liveSessions(accountId: string): string[] {
    return [...this.sessions].filter(([, owner]) => owner === accountId).map(([id]) => id);
  }

  // El id de la sesión de este navegador, o null.
  currentSession(): string | null {
    return this.current && this.sessions.has(this.current) ? this.current : null;
  }
}

import type { PasswordResetsRepository } from '../domain/password-resets.repository.port.js';

interface Link {
  tokenHash: string;
  accountId: string;
  expiresAt: Date;
  used: boolean;
}

interface FakeAccount {
  passwordHash: string | null;
  googleSubject: string | null;
  sessions: number;
}

const THIRTY_DAYS_MS = 30 * 24 * 3_600_000;

// Fake en memoria: lleva cuentas y sesiones de mentira para que el contrato cuente sus efectos.
export class InMemoryPasswordResets implements PasswordResetsRepository {
  private readonly links: Link[] = [];
  private readonly accounts = new Map<string, FakeAccount>();
  private sequence = 0;

  seedAccount(withGoogle: boolean): string {
    const id = `00000000-0000-4000-8000-${String(++this.sequence).padStart(12, '0')}`;
    this.accounts.set(id, {
      passwordHash: 'hash-viejo',
      googleSubject: withGoogle ? 'sub-google' : null,
      sessions: 0,
    });
    return id;
  }

  seedSession(accountId: string): void {
    this.account(accountId).sessions += 1;
  }

  passwordHashOf(accountId: string): string | null {
    return this.account(accountId).passwordHash;
  }

  googleSubjectOf(accountId: string): string | null {
    return this.account(accountId).googleSubject;
  }

  sessionCount(accountId: string): number {
    return this.account(accountId).sessions;
  }

  async issue(input: {
    accountId: string;
    tokenHash: string;
    createdBy: string;
    expiresAt: Date;
    now: Date;
  }): Promise<void> {
    const limit = input.now.getTime() - THIRTY_DAYS_MS;
    const keep = this.links.filter(
      (link) =>
        (link.used || link.accountId !== input.accountId) && link.expiresAt.getTime() >= limit
    );
    this.links.splice(0, this.links.length, ...keep, {
      tokenHash: input.tokenHash,
      accountId: input.accountId,
      expiresAt: input.expiresAt,
      used: false,
    });
  }

  async consume(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
  }): Promise<string | null> {
    const link = this.links.find((l) => l.tokenHash === input.tokenHash);
    if (!link || link.used || link.expiresAt.getTime() <= input.now.getTime()) return null;
    link.used = true;
    const account = this.accounts.get(link.accountId);
    if (account) {
      account.passwordHash = input.passwordHash;
      account.sessions = 0;
    }
    return link.accountId;
  }

  private account(id: string): FakeAccount {
    const found = this.accounts.get(id);
    if (!found) throw new Error(`Cuenta de mentira desconocida: ${id}`);
    return found;
  }
}

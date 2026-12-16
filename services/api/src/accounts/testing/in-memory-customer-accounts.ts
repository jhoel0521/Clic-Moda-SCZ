import { randomUUID } from 'node:crypto';
import { CustomerAccount } from '../domain/entities/customer-account.entity.js';
import type {
  CustomerAccountsRepository,
  ProfileChanges,
} from '../domain/customer-accounts.repository.port.js';
import { EmailTakenError, PhoneAlreadyValidatedError } from '../domain/errors/account.errors.js';
import type { AccountEmail } from '../domain/value-objects/account-email.vo.js';
import type { AccountName } from '../domain/value-objects/account-name.vo.js';

// Fake en memoria: aplica las mismas reglas que Postgres. Lleva sesiones y enlaces de mentira para
// que el contrato pueda contar lo que `takeOverForGoogle`, `updateProfile` y `delete` borran.
export class InMemoryCustomerAccounts implements CustomerAccountsRepository {
  private readonly accounts = new Map<string, CustomerAccount>();
  private readonly sessions = new Map<string, number>();
  private readonly resets = new Map<string, number>();

  seedSession(accountId: string): void {
    this.sessions.set(accountId, this.sessionCount(accountId) + 1);
  }

  seedReset(accountId: string): void {
    this.resets.set(accountId, this.unusedResetCount(accountId) + 1);
  }

  sessionCount(accountId: string): number {
    return this.sessions.get(accountId) ?? 0;
  }

  unusedResetCount(accountId: string): number {
    return this.resets.get(accountId) ?? 0;
  }

  async create(input: {
    email: AccountEmail;
    passwordHash: string;
    now: Date;
  }): Promise<CustomerAccount> {
    this.assertFree(input.email, null);
    return this.insert(input.email, input.now, { passwordHash: input.passwordHash });
  }

  async createFromGoogle(input: {
    email: AccountEmail;
    name: AccountName | null;
    subject: string;
    now: Date;
  }): Promise<CustomerAccount> {
    this.assertFree(input.email, input.subject);
    return this.insert(input.email, input.now, {
      name: input.name,
      googleSubject: input.subject,
      emailVerifiedAt: input.now,
    });
  }

  async findById(id: string): Promise<CustomerAccount | null> {
    return this.accounts.get(id) ?? null;
  }

  async findByEmail(email: AccountEmail): Promise<CustomerAccount | null> {
    return this.all().find((account) => account.email.value === email.value) ?? null;
  }

  async findByGoogleSubject(subject: string): Promise<CustomerAccount | null> {
    return this.all().find((account) => account.googleSubject === subject) ?? null;
  }

  async attachGoogle(id: string, subject: string): Promise<CustomerAccount | null> {
    return this.change(id, { googleSubject: subject, updatedAt: new Date() });
  }

  async takeOverForGoogle(id: string, subject: string, now: Date): Promise<CustomerAccount | null> {
    const taken = this.change(id, {
      googleSubject: subject,
      emailVerifiedAt: now,
      passwordHash: null,
      phone: null,
      phoneValidatedAt: null,
      phoneValidatedBy: null,
      updatedAt: now,
    });
    if (taken) this.clearSessionsAndResets(id);
    return taken;
  }

  async updateProfile(
    id: string,
    changes: ProfileChanges,
    now: Date
  ): Promise<CustomerAccount | null> {
    const current = this.accounts.get(id);
    if (!current) return null;
    const phoneChanged =
      changes.phone !== undefined && changes.phone.value !== current.phone?.value;
    if (phoneChanged) this.resets.delete(id);
    const reset = phoneChanged ? { phoneValidatedAt: null, phoneValidatedBy: null } : {};
    return this.change(id, { ...definedOnly(changes), ...reset, updatedAt: now });
  }

  async setPasswordHash(id: string, hash: string): Promise<void> {
    this.change(id, { passwordHash: hash, updatedAt: new Date() });
  }

  async validatePhone(
    id: string,
    input: { by: string; now: Date }
  ): Promise<CustomerAccount | null> {
    const current = this.accounts.get(id);
    if (!current?.phone) return null;
    const other = this.all().find(
      (a) => a.id !== id && a.phoneValidated && a.phone?.value === current.phone?.value
    );
    if (other) throw new PhoneAlreadyValidatedError(other.email.value);
    return this.change(id, {
      phoneValidatedAt: input.now,
      phoneValidatedBy: input.by,
      updatedAt: input.now,
    });
  }

  async search(q: string, limit: number): Promise<CustomerAccount[]> {
    const found = this.all().filter((a) => a.email.value === q || a.phone?.value === q);
    return found.slice(0, limit);
  }

  async countCreatedSince(from: Date): Promise<number> {
    return this.all().filter((account) => account.createdAt >= from).length;
  }

  async delete(id: string): Promise<boolean> {
    this.clearSessionsAndResets(id);
    return this.accounts.delete(id);
  }

  private all(): CustomerAccount[] {
    return [...this.accounts.values()];
  }

  private assertFree(email: AccountEmail, subject: string | null): void {
    const byEmail = this.all().some((account) => account.email.value === email.value);
    const bySubject = subject !== null && this.all().some((a) => a.googleSubject === subject);
    if (byEmail || bySubject) throw new EmailTakenError();
  }

  private insert(
    email: AccountEmail,
    now: Date,
    extra: Parameters<CustomerAccount['with']>[0]
  ): CustomerAccount {
    const base = CustomerAccount.restore({
      id: randomUUID(),
      email,
      emailVerifiedAt: null,
      name: null,
      phone: null,
      phoneValidatedAt: null,
      phoneValidatedBy: null,
      passwordHash: null,
      googleSubject: null,
      createdAt: now,
      updatedAt: now,
    });
    const account = base.with(extra);
    this.accounts.set(account.id, account);
    return account;
  }

  private change(
    id: string,
    changes: Parameters<CustomerAccount['with']>[0]
  ): CustomerAccount | null {
    const current = this.accounts.get(id);
    if (!current) return null;
    const next = current.with(changes);
    this.accounts.set(id, next);
    return next;
  }

  private clearSessionsAndResets(id: string): void {
    this.sessions.delete(id);
    this.resets.delete(id);
  }
}

const definedOnly = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;

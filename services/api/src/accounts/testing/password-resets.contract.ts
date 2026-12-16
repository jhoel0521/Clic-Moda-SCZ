import type { PasswordResetsRepository } from '../domain/password-resets.repository.port.js';

export interface ResetsHarness {
  repo: PasswordResetsRepository;
  seedAccount: (options?: { withGoogle?: boolean }) => Promise<string>;
  seedSession: (accountId: string) => Promise<void>;
  passwordHashOf: (accountId: string) => Promise<string | null>;
  googleSubjectOf: (accountId: string) => Promise<string | null>;
  sessionCount: (accountId: string) => Promise<number>;
}

type Factory = () => Promise<ResetsHarness> | ResetsHarness;

export const NOW = new Date('2026-12-01T10:00:00Z');
const HOUR = 3_600_000;
const STAFF = '11111111-1111-4111-8111-111111111111';
export const hashOf = (n: number): string => n.toString(16).padStart(64, '0');

export const issueFor = (repo: PasswordResetsRepository, accountId: string, n: number) =>
  repo.issue({
    accountId,
    tokenHash: hashOf(n),
    createdBy: STAFF,
    expiresAt: new Date(NOW.getTime() + HOUR),
    now: NOW,
  });

const consume = (repo: PasswordResetsRepository, n: number, at = NOW) =>
  repo.consume({ tokenHash: hashOf(n), passwordHash: `hash-nuevo-${n}`, now: at });

function consumeCases(make: Factory): void {
  it('emite y consume: pone el hash, cierra las sesiones y conserva el Google', async () => {
    const h = await make();
    const account = await h.seedAccount({ withGoogle: true });
    await h.seedSession(account);
    await issueFor(h.repo, account, 1);

    expect(await consume(h.repo, 1)).toBe(account);

    expect(await h.passwordHashOf(account)).toBe('hash-nuevo-1');
    expect(await h.sessionCount(account)).toBe(0);
    expect(await h.googleSubjectOf(account)).not.toBeNull();
  });

  it('un hash desconocido da null y no cambia nada', async () => {
    const h = await make();
    const account = await h.seedAccount();

    expect(await consume(h.repo, 99)).toBeNull();
    expect(await h.passwordHashOf(account)).toBe('hash-viejo');
  });
}

function rejectionCases(make: Factory): void {
  it('consumir dos veces da null la segunda', async () => {
    const h = await make();
    const account = await h.seedAccount();
    await issueFor(h.repo, account, 1);
    await consume(h.repo, 1);

    expect(await consume(h.repo, 1)).toBeNull();
    expect(await h.passwordHashOf(account)).toBe('hash-nuevo-1');
  });

  it('un enlace vencido da null', async () => {
    const h = await make();
    const account = await h.seedAccount();
    await issueFor(h.repo, account, 1);

    expect(await consume(h.repo, 1, new Date(NOW.getTime() + 2 * HOUR))).toBeNull();
    expect(await h.passwordHashOf(account)).toBe('hash-viejo');
  });

  // PR «A new link voids the previous one»
  it('un enlace nuevo anula al anterior', async () => {
    const h = await make();
    const account = await h.seedAccount();
    await issueFor(h.repo, account, 1);
    await issueFor(h.repo, account, 2);

    expect(await consume(h.repo, 1)).toBeNull();
    expect(await consume(h.repo, 2)).toBe(account);
  });
}

// Contrato del puerto PasswordResetsRepository: lo cumplen el fake y Postgres.
export function passwordResetsContract(label: string, make: Factory): void {
  describe(`PasswordResetsRepository (${label})`, () => {
    consumeCases(make);
    rejectionCases(make);
  });
}

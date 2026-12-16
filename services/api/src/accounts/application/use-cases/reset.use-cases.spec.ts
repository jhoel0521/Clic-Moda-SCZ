import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import {
  AccountNotFoundError,
  AccountWithoutPhoneError,
  ResetLinkInvalidError,
} from '../../domain/errors/account.errors.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { AccountName } from '../../domain/value-objects/account-name.vo.js';
import { AccountPhone } from '../../domain/value-objects/account-phone.vo.js';
import { FakePasswordHasher } from '../../testing/fake-password-hasher.js';
import { FakeResetTokens } from '../../testing/fake-reset-tokens.js';
import { InMemoryCustomerAccounts } from '../../testing/in-memory-customer-accounts.js';
import { InMemoryPasswordResets } from '../../testing/in-memory-password-resets.js';
import { CreateResetLinkUseCase } from './create-reset-link.use-case.js';
import { UseResetLinkUseCase } from './use-reset-link.use-case.js';

const NOW = new Date('2026-12-01T10:00:00Z');
const SETTINGS = { shopPublicUrl: 'https://clicmoda.bo' };
const STAFF = '11111111-1111-4111-8111-111111111111';

function build() {
  const accounts = new InMemoryCustomerAccounts();
  const resets = new InMemoryPasswordResets();
  const tokens = new FakeResetTokens();
  const clock = new FakeClock(NOW);
  return {
    accounts,
    resets,
    clock,
    create: new CreateResetLinkUseCase(accounts, resets, tokens, clock, SETTINGS),
    use: new UseResetLinkUseCase(resets, new FakePasswordHasher(), tokens, clock),
  };
}

async function accountWithPhone(accounts: InMemoryCustomerAccounts) {
  const email = AccountEmail.of('ana@correo.bo');
  const account = await accounts.create({ email, passwordHash: 'h', now: NOW });
  const changes = { name: AccountName.of('Ana'), phone: AccountPhone.of('+59171234567') };
  await accounts.updateProfile(account.id, changes, NOW);
  return account;
}

const tokenOf = (url: string): string => new URL(url).searchParams.get('t') as string;

function createCases1(): void {
  // PR «Link created»
  it('crea el enlace con su dirección, vencimiento, correo, nombre y teléfono', async () => {
    const { create, accounts } = build();
    const account = await accountWithPhone(accounts);

    const link = await create.execute({ accountId: account.id, createdBy: STAFF });

    expect(link.url).toBe('https://clicmoda.bo/cuenta/nueva-clave?t=token-1');
    expect(link.expiresAt).toEqual(new Date('2026-12-01T11:00:00Z'));
    expect(link).toMatchObject({ email: 'ana@correo.bo', name: 'Ana', phone: '+59171234567' });
  });
}

function createCases2(): void {
  // PR «Account without WhatsApp for the link»
  it('una cuenta sin WhatsApp da AccountWithoutPhoneError', async () => {
    const { create, accounts } = build();
    const email = AccountEmail.of('luz@correo.bo');
    const account = await accounts.create({ email, passwordHash: 'h', now: NOW });

    await expect(
      create.execute({ accountId: account.id, createdBy: STAFF })
    ).rejects.toBeInstanceOf(AccountWithoutPhoneError);
  });
}

function createCases3(): void {
  // PR «Unknown account»
  it('una cuenta desconocida da AccountNotFoundError', async () => {
    const { create } = build();
    const unknown = '00000000-0000-4000-8000-000000000099';

    await expect(create.execute({ accountId: unknown, createdBy: STAFF })).rejects.toBeInstanceOf(
      AccountNotFoundError
    );
  });
}

function createCases(): void {
  createCases1();
  createCases2();
  createCases3();
}

function useCases1(): void {
  // PR «Link used»
  it('con el enlace vigente se pone la contraseña y el enlace queda gastado', async () => {
    const { create, use, accounts, resets } = build();
    const account = await accountWithPhone(accounts);
    resets.seedAccount(false);
    const token = tokenOf((await create.execute({ accountId: account.id, createdBy: STAFF })).url);

    await expect(use.execute({ token, password: 'nueva-clave-123' })).resolves.toBeUndefined();

    // PR «Link already used»
    await expect(use.execute({ token, password: 'otra-clave-123' })).rejects.toBeInstanceOf(
      ResetLinkInvalidError
    );
  });
}

function useCases2(): void {
  // PR «Short password keeps the link»
  it('una contraseña corta da 422 y el enlace todavía sirve', async () => {
    const { create, use, accounts } = build();
    const account = await accountWithPhone(accounts);
    const token = tokenOf((await create.execute({ accountId: account.id, createdBy: STAFF })).url);

    await expect(use.execute({ token, password: '1234567' })).rejects.toBeInstanceOf(
      FieldValidationError
    );

    await expect(use.execute({ token, password: 'nueva-clave-123' })).resolves.toBeUndefined();
  });
}

function useCases(): void {
  useCases1();
  useCases2();
}

function edgeCases1(): void {
  it('un token desconocido y un enlace vencido dan ResetLinkInvalidError', async () => {
    const { create, use, accounts, clock } = build();
    const account = await accountWithPhone(accounts);
    const token = tokenOf((await create.execute({ accountId: account.id, createdBy: STAFF })).url);

    await expect(
      use.execute({ token: 'nada', password: 'nueva-clave-123' })
    ).rejects.toBeInstanceOf(ResetLinkInvalidError);
    clock.advance(61 * 60 * 1000);
    await expect(use.execute({ token, password: 'nueva-clave-123' })).rejects.toBeInstanceOf(
      ResetLinkInvalidError
    );
  });
}

function edgeCases2(): void {
  // PR «Google account gets a password»
  it('una cuenta de Google gana contraseña y conserva el Google', async () => {
    const { resets, use } = build();
    const id = resets.seedAccount(true);
    const tokens = new FakeResetTokens();
    const { token, hash } = tokens.generate();
    const expiresAt = new Date(NOW.getTime() + 3_600_000);
    await resets.issue({ accountId: id, tokenHash: hash, createdBy: STAFF, expiresAt, now: NOW });

    await use.execute({ token, password: 'nueva-clave-123' });

    expect(resets.passwordHashOf(id)).toBe('fake:1:nueva-clave-123');
    expect(resets.googleSubjectOf(id)).not.toBeNull();
  });
}

function edgeCases(): void {
  edgeCases1();
  edgeCases2();
}

describe('CreateResetLinkUseCase', createCases);
describe('UseResetLinkUseCase', () => {
  useCases();
  edgeCases();
});

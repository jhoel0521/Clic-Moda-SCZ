import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { CustomerAccount } from '../../domain/entities/customer-account.entity.js';
import { EmailTakenError } from '../../domain/errors/account.errors.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { AccountPhone } from '../../domain/value-objects/account-phone.vo.js';
import { InMemoryCustomerAccounts } from '../../testing/in-memory-customer-accounts.js';
import { SignInWithGoogleUseCase } from './sign-in-with-google.use-case.js';

const NOW = new Date('2026-12-01T10:00:00Z');

function build(accounts = new InMemoryCustomerAccounts()) {
  return { accounts, google: new SignInWithGoogleUseCase(accounts, new FakeClock(NOW)) };
}

const luz = { subject: 'sub-luz', email: 'luz@gmail.com', name: 'Luz' };

async function passwordAccount(accounts: InMemoryCustomerAccounts): Promise<CustomerAccount> {
  const email = AccountEmail.of('ana@correo.bo');
  const account = await accounts.create({ email, passwordHash: 'hash', now: NOW });
  await accounts.updateProfile(account.id, { phone: AccountPhone.of('+59171234567') }, NOW);
  return account;
}

function createCases1(): void {
  // CA «First sign-in with Google»
  it('crea la cuenta con el correo verificado, el nombre recortado a 80 y sin WhatsApp', async () => {
    const { google, accounts } = build();

    const result = await google.execute({ ...luz, name: ` ${'x'.repeat(100)} ` });

    expect(result).toMatchObject({ email: 'luz@gmail.com', phone: null, hasGoogle: true });
    expect(result?.name).toHaveLength(80);
    expect((await accounts.findByGoogleSubject('sub-luz'))?.emailVerified).toBe(true);
  });
}

function createCases2(): void {
  it('un nombre vacío de Google da una cuenta sin nombre', async () => {
    const result = await build().google.execute({ ...luz, name: '   ' });

    expect(result?.name).toBeNull();
  });
}

function createCases3(): void {
  // CA «Returning with Google»
  it('la misma persona vuelve y abre la cuenta que ya existe', async () => {
    const { google } = build();
    const first = await google.execute(luz);

    const again = await google.execute(luz);

    expect(again?.id).toBe(first?.id);
  });
}

function createCases(): void {
  createCases1();
  createCases2();
  createCases3();
}

function linkCases1(): void {
  // CA «Google for a verified email»
  it('suma el Google a una cuenta de correo verificado y conserva contraseña y número', async () => {
    const { google, accounts } = build();
    const account = await passwordAccount(accounts);
    const verified = account.with({ emailVerifiedAt: NOW });
    vi.spyOn(accounts, 'findByEmail').mockResolvedValueOnce(verified);

    const result = await google.execute({ subject: 'sub-nuevo', email: 'ana@correo.bo' });

    expect(result).toMatchObject({ id: account.id, hasPassword: true, hasGoogle: true });
    expect(result?.phone).toBe('+59171234567');
  });
}

function linkCases2(): void {
  it('otro identificador para el mismo correo da null', async () => {
    const { google } = build();
    await google.execute(luz);

    expect(await google.execute({ ...luz, subject: 'otro' })).toBeNull();
  });
}

function linkCases(): void {
  linkCases1();
  linkCases2();
}

function takeOverCases1(): void {
  // CA «Someone registered her email first»
  it('Google gana sobre una cuenta de correo sin verificar', async () => {
    const { google, accounts } = build();
    const account = await passwordAccount(accounts);
    accounts.seedSession(account.id);

    const result = await google.execute({
      subject: 'sub-ana',
      email: 'ana@correo.bo',
      name: 'Ana',
    });

    expect(result).toMatchObject({
      id: account.id,
      hasPassword: false,
      phone: null,
      hasGoogle: true,
    });
    expect((await accounts.findById(account.id))?.emailVerified).toBe(true);
    expect(accounts.sessionCount(account.id)).toBe(0);
  });
}

function takeOverCases2(): void {
  it('dos primeras entradas a la vez: la que pierde relee y abre la cuenta que quedó', async () => {
    const accounts = new InMemoryCustomerAccounts();
    const { google } = build(accounts);
    const winner = await build(accounts).google.execute(luz);
    vi.spyOn(accounts, 'findByGoogleSubject').mockResolvedValueOnce(null);
    vi.spyOn(accounts, 'findByEmail').mockResolvedValueOnce(null);
    vi.spyOn(accounts, 'createFromGoogle').mockRejectedValueOnce(new EmailTakenError());

    const result = await google.execute(luz);

    expect(result?.id).toBe(winner?.id);
  });
}

function takeOverCases(): void {
  takeOverCases1();
  takeOverCases2();
}

describe('SignInWithGoogleUseCase', () => {
  createCases();
  linkCases();
  takeOverCases();
});

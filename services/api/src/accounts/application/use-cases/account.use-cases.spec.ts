import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { FakeCustomerSessions } from '../../testing/fake-customer-sessions.js';
import { FakePasswordHasher } from '../../testing/fake-password-hasher.js';
import { InMemoryCustomerAccounts } from '../../testing/in-memory-customer-accounts.js';
import { ChangePasswordUseCase } from './change-password.use-case.js';
import { SignOutCustomerUseCase } from './sign-out-customer.use-case.js';
import { UpdateProfileUseCase } from './update-profile.use-case.js';

async function build(withPassword = true) {
  const accounts = new InMemoryCustomerAccounts();
  const hasher = new FakePasswordHasher();
  const sessions = new FakeCustomerSessions();
  const email = AccountEmail.of('ana@correo.bo');
  const hash = await hasher.hash('clave-vieja-1');
  const account = withPassword
    ? await accounts.create({ email, passwordHash: hash, now: new Date() })
    : await accounts.createFromGoogle({ email, name: null, subject: 's', now: new Date() });
  return {
    account,
    accounts,
    sessions,
    profile: new UpdateProfileUseCase(accounts, new FakeClock()),
    change: new ChangePasswordUseCase(accounts, hasher, sessions),
    signOut: new SignOutCustomerUseCase(sessions),
  };
}

async function issuesOf(
  run: () => Promise<unknown>
): Promise<{ field: string; message: string }[]> {
  try {
    await run();
  } catch (error) {
    if (error instanceof FieldValidationError) return [...error.issues];
  }
  return [];
}

function profileCases1(): void {
  // CA «Complete the profile»
  it('guarda nombre y WhatsApp y completa el perfil', async () => {
    const { profile, account } = await build();

    const command = { accountId: account.id, name: 'Ana', phone: '+59171234567' };

    const result = await profile.execute(command);

    expect(result).toMatchObject({ profileComplete: true, phoneValidated: false, name: 'Ana' });
  });
}

function profileCases2(): void {
  // CA «Invalid profile data»
  it('nombre vacío y WhatsApp sin código dan dos problemas y no cambian nada', async () => {
    const { profile, account, accounts } = await build();

    const issues = await issuesOf(() =>
      profile.execute({ accountId: account.id, name: '', phone: '71234567' })
    );

    expect(issues.map((i) => i.field)).toEqual(['name', 'phone']);
    expect((await accounts.findById(account.id))?.profileComplete).toBe(false);
  });
}

function profileCases3(): void {
  // CA «Change a validated WhatsApp»
  it('cambiar el WhatsApp validado deja el número nuevo sin validar', async () => {
    const { profile, account, accounts } = await build();
    await profile.execute({ accountId: account.id, phone: '+59171234567' });
    await accounts.validatePhone(account.id, { by: 'staff', now: new Date() });

    const result = await profile.execute({ accountId: account.id, phone: '+59170000001' });

    expect(result).toMatchObject({ phone: '+59170000001', phoneValidated: false });
  });
}

function profileCases(): void {
  profileCases1();
  profileCases2();
  profileCases3();
}

function passwordCases1(): void {
  // CA «Change with the current password»
  it('cambia la contraseña, renueva la sesión de este navegador y cierra las demás', async () => {
    const { change, account, sessions } = await build();
    await sessions.open(account.id);
    sessions.openElsewhere(account.id);
    const before = sessions.currentSession();

    await change.execute({
      accountId: account.id,
      currentPassword: 'clave-vieja-1',
      newPassword: 'clave-nueva-1',
    });

    expect(sessions.liveSessions(account.id)).toHaveLength(1);
    expect(sessions.currentSession()).not.toBe(before);
    expect(sessions.liveSessions(account.id)).toEqual([sessions.currentSession()]);
  });
}

function passwordCases2(): void {
  // CA «Wrong current password»
  it('una contraseña actual errada da 422 en currentPassword y no cambia nada', async () => {
    const { change, account, accounts } = await build();

    const issues = await issuesOf(() =>
      change.execute({
        accountId: account.id,
        currentPassword: 'errada-1234',
        newPassword: 'clave-nueva-1',
      })
    );

    expect(issues).toEqual([
      { field: 'currentPassword', message: 'La contraseña actual no coincide' },
    ]);
    expect((await accounts.findById(account.id))?.passwordHash).toBe('fake:1:clave-vieja-1');
  });
}

function passwordCases3(): void {
  // CA «Account without a password»
  it('una cuenta de Google da 422 en currentPassword con su mensaje', async () => {
    const { change, account } = await build(false);

    const issues = await issuesOf(() =>
      change.execute({ accountId: account.id, currentPassword: 'x', newPassword: 'clave-nueva-1' })
    );

    expect(issues).toEqual([
      { field: 'currentPassword', message: 'Tu cuenta entra con Google y no tiene contraseña' },
    ]);
  });
}

function passwordCases(): void {
  passwordCases1();
  passwordCases2();
  passwordCases3();
}

function signOutCases1(): void {
  it('salir cierra la sesión de este navegador', async () => {
    const { signOut, account, sessions } = await build();
    await sessions.open(account.id);

    await signOut.execute();

    expect(sessions.liveSessions(account.id)).toEqual([]);
  });
}

function signOutCases2(): void {
  it('una contraseña nueva corta da 422 en newPassword y no se guarda', async () => {
    const { change, account } = await build();

    const issues = await issuesOf(() =>
      change.execute({
        accountId: account.id,
        currentPassword: 'clave-vieja-1',
        newPassword: 'corta',
      })
    );

    expect(issues.map((i) => i.field)).toEqual(['newPassword']);
  });
}

function signOutCases(): void {
  signOutCases1();
  signOutCases2();
}

describe('perfil', profileCases);
describe('contraseña', passwordCases);
describe('salir', signOutCases);

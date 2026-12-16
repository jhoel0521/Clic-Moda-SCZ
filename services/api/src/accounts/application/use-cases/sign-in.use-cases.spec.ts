import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { InvalidCredentialsError } from '../../domain/errors/account.errors.js';
import { FakePasswordHasher } from '../../testing/fake-password-hasher.js';
import { InMemoryCustomerAccounts } from '../../testing/in-memory-customer-accounts.js';
import { SignInCustomerUseCase } from './sign-in-customer.use-case.js';
import { SignUpCustomerUseCase } from './sign-up-customer.use-case.js';

function build() {
  const accounts = new InMemoryCustomerAccounts();
  const hasher = new FakePasswordHasher();
  return {
    accounts,
    hasher,
    signUp: new SignUpCustomerUseCase(accounts, hasher, new FakeClock()),
    signIn: new SignInCustomerUseCase(accounts, hasher),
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

function signUpCases1(): void {
  // CA «New account»
  it('crea la cuenta sin la contraseña en el resultado', async () => {
    const { signUp } = build();

    const account = await signUp.execute({ email: 'ana@correo.bo', password: 'clave-de-ana' });

    expect(account).toMatchObject({ email: 'ana@correo.bo', hasPassword: true });
    expect(account).toMatchObject({ profileComplete: false, phoneValidated: false });
    expect(JSON.stringify(account)).not.toContain('clave-de-ana');
  });
}

function signUpCases2(): void {
  // CA «Email written with capitals and spaces»
  it('guarda el correo normalizado y el segundo registro falla en email', async () => {
    const { signUp } = build();
    await signUp.execute({ email: ' Ana@Correo.BO ', password: 'clave-de-ana' });

    const second = await issuesOf(() =>
      signUp.execute({ email: 'ana@correo.bo', password: 'otra-clave-1' })
    );

    expect(second.map((i) => i.field)).toEqual(['email']);
  });
}

function signUpCases(): void {
  signUpCases1();
  signUpCases2();
}

function signUpErrorCases1(): void {
  // CA «Email already has an account»
  it('un correo con cuenta da 422 en email con el mensaje de D2', async () => {
    const { signUp } = build();
    await signUp.execute({ email: 'ana@correo.bo', password: 'clave-de-ana' });

    const issues = await issuesOf(() =>
      signUp.execute({ email: 'ana@correo.bo', password: 'clave-de-ana' })
    );

    expect(issues).toEqual([
      {
        field: 'email',
        message: 'Ese correo ya tiene cuenta. Entra con tu contraseña o con Google',
      },
    ]);
  });
}

function signUpErrorCases2(): void {
  // CA «Not an email and short password»
  it('un correo inválido y una contraseña corta dan los dos problemas juntos', async () => {
    const { signUp, accounts } = build();

    const issues = await issuesOf(() =>
      signUp.execute({ email: 'ana-correo', password: '1234567' })
    );

    expect(issues.map((i) => i.field)).toEqual(['email', 'password']);
    expect(await accounts.countCreatedSince(new Date(0))).toBe(0);
  });
}

function signUpErrorCases(): void {
  signUpErrorCases1();
  signUpErrorCases2();
}

function signInCases1(): void {
  // CA «Right password»
  it('entra con la contraseña correcta', async () => {
    const { signUp, signIn } = build();
    await signUp.execute({ email: 'ana@correo.bo', password: 'clave-de-ana' });

    const account = await signIn.execute({ email: ' ANA@correo.bo', password: 'clave-de-ana' });

    expect(account.email).toBe('ana@correo.bo');
  });
}

function signInCases2(): void {
  // CA «Unknown email and wrong password look the same»
  it('correo sin cuenta y contraseña errada dan el mismo error y el hasher corre siempre', async () => {
    const { signUp, signIn, hasher } = build();
    await signUp.execute({ email: 'ana@correo.bo', password: 'clave-de-ana' });

    const unknown = () => signIn.execute({ email: 'nadie@correo.bo', password: 'clave-de-ana' });
    const wrong = () => signIn.execute({ email: 'ana@correo.bo', password: 'errada-1234' });

    await expect(unknown()).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(wrong()).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(hasher.verifyCalls.map((call) => call.hash === null)).toEqual([true, false]);
  });
}

function signInCases3(): void {
  // CA «Google account without a password»
  it('una cuenta de Google sin contraseña da el mismo error', async () => {
    const { accounts, signIn } = build();
    const email = AccountEmail.of('luz@gmail.com');
    await accounts.createFromGoogle({ email, name: null, subject: 's', now: new Date() });

    await expect(
      signIn.execute({ email: 'luz@gmail.com', password: 'cualquiera-1' })
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
}

function signInCases4(): void {
  it('un texto que no es correo también da el mismo error', async () => {
    await expect(build().signIn.execute({ email: 'x', password: 'abc' })).rejects.toBeInstanceOf(
      InvalidCredentialsError
    );
  });
}

function signInCases(): void {
  signInCases1();
  signInCases2();
  signInCases3();
  signInCases4();
}

describe('SignUpCustomerUseCase', () => {
  signUpCases();
  signUpErrorCases();
});

describe('SignInCustomerUseCase', () => {
  signInCases();
});

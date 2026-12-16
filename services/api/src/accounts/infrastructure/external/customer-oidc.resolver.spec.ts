import type { AuthenticationRegistry, OidcProfile } from '@nestjs/authentication';
import { SignInWithGoogleUseCase } from '../../application/use-cases/sign-in-with-google.use-case.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { InMemoryCustomerAccounts } from '../../testing/in-memory-customer-accounts.js';
import { CustomerOidcResolver } from './customer-oidc.resolver.js';

function build() {
  const accounts = new InMemoryCustomerAccounts();
  const useCase = new SignInWithGoogleUseCase(accounts, new FakeClock());
  const execute = vi.spyOn(useCase, 'execute');
  const registerHandler = vi.fn();
  const registry = { registerHandler } as unknown as AuthenticationRegistry;
  return {
    accounts,
    execute,
    registry: { registerHandler },
    resolver: new CustomerOidcResolver(useCase, registry),
  };
}

const profile = (over: Partial<OidcProfile> = {}): OidcProfile => ({
  provider: 'google',
  subject: 'sub-luz',
  email: 'luz@gmail.com',
  emailVerified: true,
  name: 'Luz',
  claims: {},
  ...over,
});

const tokens = { accessToken: 'token-de-prueba' };

function registerCases(): void {
  it('se registra como el manejador `oidc` del paquete', () => {
    const { registry, resolver } = build();

    expect(registry.registerHandler).toHaveBeenCalledWith('oidc', resolver);
  });
}

function refusalCases(): void {
  // CA «Google email not verified»
  it('con el correo sin verificar devuelve null sin llamar al caso de uso ni crear nada', async () => {
    const { resolver, execute, accounts } = build();

    expect(await resolver.resolveUser(profile({ emailVerified: false }), tokens, {})).toBeNull();

    expect(execute).not.toHaveBeenCalled();
    expect(await accounts.findByGoogleSubject('sub-luz')).toBeNull();
  });

  it('sin correo devuelve null sin llamar al caso de uso', async () => {
    const { resolver, execute } = build();

    expect(await resolver.resolveUser(profile({ email: undefined }), tokens, {})).toBeNull();

    expect(execute).not.toHaveBeenCalled();
  });
}

function acceptCases(): void {
  it('con el correo verificado devuelve el id de la cuenta', async () => {
    const { resolver, accounts } = build();

    const user = await resolver.resolveUser(profile(), tokens, {});

    expect(user).toEqual({ id: (await accounts.findByGoogleSubject('sub-luz'))?.id });
  });

  it('no sirve el flujo de conectar Google a una cuenta con sesión', async () => {
    const { resolver, execute } = build();

    expect(await resolver.resolveUser(profile(), tokens, { linkTo: { id: 'x' } })).toBeNull();

    expect(execute).not.toHaveBeenCalled();
  });
}

describe('CustomerOidcResolver', () => {
  registerCases();
  refusalCases();
  acceptCases();
});

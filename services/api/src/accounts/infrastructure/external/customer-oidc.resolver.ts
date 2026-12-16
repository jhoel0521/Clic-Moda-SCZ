import {
  AuthenticationRegistry,
  OidcAccountResolver,
  type OAuthTokens,
  type OidcProfile,
  type OidcResolveContext,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { SignInWithGoogleUseCase } from '../../application/use-cases/sign-in-with-google.use-case.js';

// Resuelve la entrada con Google a una cuenta (D4). Sin correo verificado por Google devuelve `null`
// (el paquete responde 403) sin llamar al caso de uso: no se crea ni cambia nada. Tampoco sirve el
// flujo de «conectar Google» (`linkTo`): el plan no lo ofrece.
@Injectable()
export class CustomerOidcResolver extends OidcAccountResolver {
  constructor(
    private readonly signInWithGoogle: SignInWithGoogleUseCase,
    registry: AuthenticationRegistry
  ) {
    super();
    registry.registerHandler('oidc', this);
  }

  async resolveUser(
    profile: OidcProfile,
    _tokens: OAuthTokens,
    context: OidcResolveContext
  ): Promise<{ id: string } | null> {
    if (context.linkTo || !profile.emailVerified || !profile.email) return null;
    const account = await this.signInWithGoogle.execute({
      subject: profile.subject,
      email: profile.email,
      name: profile.name ?? null,
    });
    return account ? { id: account.id } : null;
  }
}

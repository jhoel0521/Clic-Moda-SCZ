import { OidcService, Public, SessionService } from '@nestjs/authentication';
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { GetAccountUseCase } from '../../application/use-cases/get-account.use-case.js';
import type { AccountResult } from '../../application/dtos/account.dtos.js';
import { CustomerAuthThrottlerGuard } from './customer-auth-throttler.guard.js';
import { CUSTOMER_COOKIE_NAME } from '../external/customer-authentication.options.js';

// Entrar con Google (D4, D9). La tienda llama con `fetch`, así que no hay redirecciones: el login
// responde la dirección de Google y el regreso responde la cuenta. El paquete pone y borra las
// cookies `oidc_tx` y de sesión, y responde 400, 401, 403 o 502 según falle.
@Public()
@UseGuards(CustomerAuthThrottlerGuard)
@Controller('customer/auth')
export class CustomerOidcController {
  constructor(
    private readonly oidc: OidcService,
    private readonly sessions: SessionService,
    private readonly getAccount: GetAccountUseCase
  ) {}

  @Get(':provider/login')
  async login(@Param('provider') provider: string): Promise<{ url: string }> {
    const { url } = await this.oidc.start(provider);
    return { url };
  }

  @Get(':provider/callback')
  async callback(
    @Param('provider') provider: string,
    @Query() query: Record<string, unknown>
  ): Promise<{ account: AccountResult }> {
    const { cookies } = await this.oidc.finish(provider, query);
    const session = await this.sessions.validate(this.sessionToken(cookies));
    return { account: await this.getAccount.execute({ accountId: session?.userId ?? '' }) };
  }

  // El valor de la cookie de sesión que abrió `finish`, de sus `Set-Cookie`.
  private sessionToken(cookies: readonly string[]): string | undefined {
    const pair = cookies.find((cookie) => cookie.startsWith(`${CUSTOMER_COOKIE_NAME}=`));
    return this.sessions.tokenFrom({ headers: { cookie: pair?.split(';')[0] } });
  }
}

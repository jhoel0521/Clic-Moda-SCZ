import { CurrentUser, Public } from '@nestjs/authentication';
import { Body, Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import {
  CustomerRoute,
  type CustomerPrincipal,
} from '../../../shared/infrastructure/auth/customer-session.js';
import type { AccountResult } from '../../application/dtos/account.dtos.js';
import {
  CUSTOMER_SESSIONS,
  type CustomerSessionsPort,
} from '../../application/ports/customer-sessions.port.js';
import { SignInCustomerUseCase } from '../../application/use-cases/sign-in-customer.use-case.js';
import { SignOutCustomerEverywhereUseCase } from '../../application/use-cases/sign-out-customer-everywhere.use-case.js';
import { SignOutCustomerUseCase } from '../../application/use-cases/sign-out-customer.use-case.js';
import { SignUpCustomerUseCase } from '../../application/use-cases/sign-up-customer.use-case.js';
import { UseResetLinkUseCase } from '../../application/use-cases/use-reset-link.use-case.js';
import { CustomerAuthThrottlerGuard } from './customer-auth-throttler.guard.js';
import {
  type CredentialsDto,
  credentialsSchema,
  type ResetDto,
  resetSchema,
} from './customer-auth.schemas.js';
import { CustomerLoginThrottlerGuard } from './customer-login-throttler.guard.js';
import { NoStore } from './no-store.decorator.js';

// Registrarse, entrar y salir (D9). Los casos de uso no abren la sesión: la abre este controlador,
// que es donde el paquete conoce la petición y su cookie.
@Controller('customer/auth')
export class CustomerAuthController {
  constructor(
    private readonly signUp: SignUpCustomerUseCase,
    private readonly signIn: SignInCustomerUseCase,
    private readonly signOut: SignOutCustomerUseCase,
    private readonly signOutEverywhere: SignOutCustomerEverywhereUseCase,
    private readonly useResetLink: UseResetLinkUseCase,
    @Inject(CUSTOMER_SESSIONS) private readonly sessions: CustomerSessionsPort
  ) {}

  @Public()
  @UseGuards(CustomerAuthThrottlerGuard)
  @NoStore()
  @Post('signup')
  async register(
    @Body({ schema: credentialsSchema }) body: CredentialsDto
  ): Promise<AccountResult> {
    const account = await this.signUp.execute(body);
    await this.sessions.open(account.id);
    return account;
  }

  @Public()
  @UseGuards(CustomerAuthThrottlerGuard, CustomerLoginThrottlerGuard)
  @NoStore()
  @HttpCode(200)
  @Post('login')
  async login(@Body({ schema: credentialsSchema }) body: CredentialsDto): Promise<AccountResult> {
    const account = await this.signIn.execute(body);
    await this.sessions.open(account.id);
    return account;
  }

  // Sin sesión, o con una cookie vieja, también responde 204.
  @CustomerRoute({ optional: true })
  @HttpCode(204)
  @Post('logout')
  async logout(): Promise<void> {
    await this.signOut.execute();
  }

  // Cierra todas las sesiones de la cuenta, también esta (D14). Sin sesión responde 401.
  @CustomerRoute()
  @NoStore()
  @HttpCode(204)
  @Post('logout/all')
  async logoutEverywhere(@CurrentUser() user: CustomerPrincipal): Promise<void> {
    await this.signOutEverywhere.execute({ accountId: user.id });
  }

  @Public()
  @UseGuards(CustomerAuthThrottlerGuard)
  @NoStore()
  @HttpCode(204)
  @Post('reset')
  async reset(@Body({ schema: resetSchema }) body: ResetDto): Promise<void> {
    await this.useResetLink.execute(body);
  }
}

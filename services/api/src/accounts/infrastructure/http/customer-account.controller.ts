import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Patch, Put, UseGuards } from '@nestjs/common';
import {
  CustomerRoute,
  type CustomerPrincipal,
} from '../../../shared/infrastructure/auth/customer-session.js';
import type { AccountResult } from '../../application/dtos/account.dtos.js';
import { ChangePasswordUseCase } from '../../application/use-cases/change-password.use-case.js';
import { GetAccountUseCase } from '../../application/use-cases/get-account.use-case.js';
import { UpdateProfileUseCase } from '../../application/use-cases/update-profile.use-case.js';
import {
  type PasswordDto,
  passwordSchema,
  type ProfileDto,
  profileSchema,
} from './customer-account.schemas.js';
import { CustomerLoginThrottlerGuard } from './customer-login-throttler.guard.js';
import { NoStore } from './no-store.decorator.js';

// La cuenta de la clienta con sesión (D3, D7, D9): perfil y contraseña. Solo valida la forma.
@CustomerRoute()
@Controller('customer/me')
export class CustomerAccountController {
  constructor(
    private readonly getAccount: GetAccountUseCase,
    private readonly updateProfile: UpdateProfileUseCase,
    private readonly changePassword: ChangePasswordUseCase
  ) {}

  @NoStore()
  @Get()
  read(@CurrentUser() user: CustomerPrincipal): Promise<AccountResult> {
    return this.getAccount.execute({ accountId: user.id });
  }

  @NoStore()
  @Patch()
  update(
    @Body({ schema: profileSchema }) body: ProfileDto,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<AccountResult> {
    return this.updateProfile.execute({ accountId: user.id, ...body });
  }

  // Cuenta en el cupo de entrada por cuenta; el caso de uso renueva la sesión de este navegador.
  @UseGuards(CustomerLoginThrottlerGuard)
  @NoStore()
  @Put('password')
  password(
    @Body({ schema: passwordSchema }) body: PasswordDto,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<AccountResult> {
    return this.changePassword.execute({ accountId: user.id, ...body });
  }
}

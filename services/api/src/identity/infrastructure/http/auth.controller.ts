import { type ApiKeySession, CurrentSession, CurrentUser, Public } from '@nestjs/authentication';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AuthenticateStaffCommand } from '../../application/dtos/authenticate-staff.command.js';
import { AuthenticateStaffUseCase } from '../../application/use-cases/authenticate-staff.use-case.js';
import {
  SignOutStaffEverywhereCommand,
  SignOutStaffEverywhereUseCase,
} from '../../application/use-cases/sign-out-staff-everywhere.use-case.js';
import {
  SignOutStaffCommand,
  SignOutStaffUseCase,
} from '../../application/use-cases/sign-out-staff.use-case.js';
import type { User } from '../../domain/entities/user.entity.js';
import { type CurrentStaffDto, toCurrentStaff } from './current-staff.dto.js';
import { LoginThrottlerGuard } from './login-throttler.guard.js';
import {
  type LoginRequestDto,
  type LoginResponseDto,
  loginRequestSchema,
  toLoginResponse,
} from './login.dto.js';

// Adaptador de entrada HTTP: solo traduce petición y respuesta; la lógica está en el caso de uso.
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authenticateStaff: AuthenticateStaffUseCase,
    private readonly signOutStaff: SignOutStaffUseCase,
    private readonly signOutStaffEverywhere: SignOutStaffEverywhereUseCase
  ) {}

  @Public() // el inicio de sesión no puede exigir sesión
  @UseGuards(LoginThrottlerGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body({ schema: loginRequestSchema }) body: LoginRequestDto
  ): Promise<LoginResponseDto> {
    const result = await this.authenticateStaff.execute(
      new AuthenticateStaffCommand(body.email, body.password)
    );
    return toLoginResponse(result);
  }

  // Perfil del usuario autenticado (cualquier rol): el admin lo usa para comprobar la sesión.
  @Get('me')
  me(@CurrentUser() user: User): CurrentStaffDto {
    return toCurrentStaff(user);
  }

  // Cierra la sesión de la petición (este dispositivo). Pide sesión del personal, no un rol.
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@CurrentSession() session: ApiKeySession): Promise<void> {
    await this.signOutStaff.execute(new SignOutStaffCommand(session.keyId));
  }

  // Cierra todas las sesiones de la persona (todos sus dispositivos, también este).
  @Post('logout/all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(@CurrentUser() user: User): Promise<void> {
    await this.signOutStaffEverywhere.execute(new SignOutStaffEverywhereCommand(user.id.value));
  }
}

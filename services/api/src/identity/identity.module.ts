import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import { PASSWORD_HASHER } from './application/ports/password-hasher.port.js';
import { STAFF_SESSION_KEYS } from './application/ports/staff-session-keys.port.js';
import { AssignRolesUseCase } from './application/use-cases/assign-roles.use-case.js';
import { AuthenticateStaffUseCase } from './application/use-cases/authenticate-staff.use-case.js';
import { ResetPasswordUseCase } from './application/use-cases/reset-password.use-case.js';
import { SearchUsersUseCase } from './application/use-cases/search-users.use-case.js';
import { SeedManagerUseCase } from './application/use-cases/seed-manager.use-case.js';
import { SignOutStaffEverywhereUseCase } from './application/use-cases/sign-out-staff-everywhere.use-case.js';
import { SignOutStaffUseCase } from './application/use-cases/sign-out-staff.use-case.js';
import { ROLE_EVENTS_REPOSITORY } from './domain/role-events.repository.port.js';
import { STAFF_SESSIONS_REPOSITORY } from './domain/staff-sessions.repository.port.js';
import { USERS_REPOSITORY } from './domain/users.repository.port.js';
import { AuthenticationPasswordHasher } from './infrastructure/external/authentication-password-hasher.js';
import { StaffSessionKeys } from './infrastructure/external/staff-session-keys.js';
import { AuthController } from './infrastructure/http/auth.controller.js';
import { StaffSessionAuth } from './infrastructure/http/staff-session-auth.provider.js';
import { StaffSessionOrmEntity } from './infrastructure/persistence/staff-session.orm-entity.js';
import { TypeOrmRoleEventsRepository } from './infrastructure/persistence/typeorm-role-events.repository.js';
import { TypeOrmStaffSessionsRepository } from './infrastructure/persistence/typeorm-staff-sessions.repository.js';
import { TypeOrmUsersRepository } from './infrastructure/persistence/typeorm-users.repository.js';
import { UserRoleEventOrmEntity } from './infrastructure/persistence/user-role-event.orm-entity.js';
import { UserOrmEntity } from './infrastructure/persistence/user.orm-entity.js';
import { UserRoleOrmEntity } from './infrastructure/persistence/user-role.orm-entity.js';

// Raíz de composición del contexto: enlaza cada puerto con su implementación.
@Module({
  imports: [
    ClockModule,
    TypeOrmModule.forFeature([
      UserOrmEntity,
      UserRoleOrmEntity,
      StaffSessionOrmEntity,
      UserRoleEventOrmEntity,
    ]),
  ],
  controllers: [AuthController],
  providers: [
    TypeOrmUsersRepository,
    { provide: USERS_REPOSITORY, useExisting: TypeOrmUsersRepository },
    { provide: ROLE_EVENTS_REPOSITORY, useClass: TypeOrmRoleEventsRepository },
    { provide: STAFF_SESSIONS_REPOSITORY, useClass: TypeOrmStaffSessionsRepository },
    { provide: PASSWORD_HASHER, useClass: AuthenticationPasswordHasher },
    StaffSessionAuth,
    StaffSessionKeys,
    { provide: STAFF_SESSION_KEYS, useExisting: StaffSessionKeys },
    AuthenticateStaffUseCase,
    SignOutStaffUseCase,
    SignOutStaffEverywhereUseCase,
    SeedManagerUseCase,
    AssignRolesUseCase,
    SearchUsersUseCase,
    ResetPasswordUseCase,
  ],
  exports: [
    USERS_REPOSITORY,
    AuthenticateStaffUseCase,
    SeedManagerUseCase,
    AssignRolesUseCase,
    SearchUsersUseCase,
    ResetPasswordUseCase,
  ],
})
export class IdentityModule {}

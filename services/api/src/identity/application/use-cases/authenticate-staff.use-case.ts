import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import { ValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { STAFF_SESSION_IDLE_MS, StaffSession } from '../../domain/entities/staff-session.entity.js';
import type { User } from '../../domain/entities/user.entity.js';
import { InvalidCredentialsError } from '../../domain/errors/invalid-credentials.error.js';
import {
  STAFF_SESSIONS_REPOSITORY,
  type StaffSessionsRepository,
} from '../../domain/staff-sessions.repository.port.js';
import { USERS_REPOSITORY, type UsersRepository } from '../../domain/users.repository.port.js';
import { Email } from '../../domain/value-objects/email.vo.js';
import type { PasswordHash } from '../../domain/value-objects/password-hash.vo.js';
import { AuthenticateStaffCommand } from '../dtos/authenticate-staff.command.js';
import { AuthenticateStaffResult } from '../dtos/authenticate-staff.result.js';
import { PASSWORD_HASHER, type PasswordHasherPort } from '../ports/password-hasher.port.js';
import { STAFF_SESSION_KEYS, type StaffSessionKeysPort } from '../ports/staff-session-keys.port.js';

// La persona y la huella de la contraseña con la que se comprobó la entrada.
interface VerifiedStaff {
  user: User;
  password: PasswordHash;
}

@Injectable()
export class AuthenticateStaffUseCase implements UseCase<
  AuthenticateStaffCommand,
  AuthenticateStaffResult
> {
  private dummyHash: Promise<PasswordHash> | null = null;

  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasherPort,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(STAFF_SESSIONS_REPOSITORY) private readonly sessions: StaffSessionsRepository,
    @Inject(STAFF_SESSION_KEYS) private readonly keys: StaffSessionKeysPort
  ) {}

  async execute(command: AuthenticateStaffCommand): Promise<AuthenticateStaffResult> {
    const { user, password } = await this.verifiedStaff(command);
    const key = this.keys.generate();
    const session = StaffSession.open({
      id: key.id,
      keyHash: key.hash,
      userId: user.id,
      now: this.clock.now(),
    });
    // Si cambiaron la contraseña mientras tanto, no se guarda nada: es una entrada con credenciales viejas.
    if (!(await this.sessions.open(session, password))) throw new InvalidCredentialsError();
    return this.toResult(user, key.key);
  }

  // Correo desconocido, contraseña errónea, cuenta sin contraseña o sin roles: el MISMO error.
  // Si el usuario no existe se verifica igual contra un hash ficticio, para igualar los tiempos.
  private async verifiedStaff(command: AuthenticateStaffCommand): Promise<VerifiedStaff> {
    const user = await this.findUser(command.email);
    const hash = user?.passwordHash ?? (await this.dummy());
    const passwordMatches = await this.hasher.verify(command.password, hash);
    if (!user?.passwordHash || !passwordMatches || user.roles.length === 0) {
      throw new InvalidCredentialsError();
    }
    return { user, password: user.passwordHash };
  }

  private async findUser(rawEmail: string): Promise<User | null> {
    try {
      return await this.users.findByEmail(Email.of(rawEmail));
    } catch (error) {
      if (error instanceof ValidationError) return null;
      throw error;
    }
  }

  private dummy(): Promise<PasswordHash> {
    this.dummyHash ??= this.hasher.hash('contraseña-ficticia');
    return this.dummyHash;
  }

  private toResult(user: User, key: string): AuthenticateStaffResult {
    return new AuthenticateStaffResult(key, STAFF_SESSION_IDLE_MS / 1000, {
      id: user.id.value,
      email: user.email.value,
      name: user.name.value,
      roles: user.roles.map((role) => role.value),
    });
  }
}

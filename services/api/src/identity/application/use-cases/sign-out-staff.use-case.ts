import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  STAFF_SESSIONS_REPOSITORY,
  type StaffSessionsRepository,
} from '../../domain/staff-sessions.repository.port.js';

export class SignOutStaffCommand {
  // La parte pública de la clave de la sesión de la petición.
  constructor(readonly sessionId: string) {}
}

// Cierra la sesión de este dispositivo: borra su fila. Las demás de la persona siguen abiertas.
@Injectable()
export class SignOutStaffUseCase implements UseCase<SignOutStaffCommand, void> {
  constructor(
    @Inject(STAFF_SESSIONS_REPOSITORY) private readonly sessions: StaffSessionsRepository
  ) {}

  async execute(command: SignOutStaffCommand): Promise<void> {
    await this.sessions.close(command.sessionId);
  }
}

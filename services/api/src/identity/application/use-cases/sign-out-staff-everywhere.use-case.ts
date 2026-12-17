import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  STAFF_SESSIONS_REPOSITORY,
  type StaffSessionsRepository,
} from '../../domain/staff-sessions.repository.port.js';
import { UserId } from '../../domain/value-objects/user-id.vo.js';

export class SignOutStaffEverywhereCommand {
  constructor(readonly userId: string) {}
}

// Cierra todas las sesiones de la persona, en todos sus dispositivos (también en el que lo pide).
@Injectable()
export class SignOutStaffEverywhereUseCase implements UseCase<SignOutStaffEverywhereCommand, void> {
  constructor(
    @Inject(STAFF_SESSIONS_REPOSITORY) private readonly sessions: StaffSessionsRepository
  ) {}

  async execute(command: SignOutStaffEverywhereCommand): Promise<void> {
    await this.sessions.closeAllOf(UserId.of(command.userId));
  }
}

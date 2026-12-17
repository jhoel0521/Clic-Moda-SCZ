import type { StaffSession } from './entities/staff-session.entity.js';
import type { PasswordHash } from './value-objects/password-hash.vo.js';
import type { UserId } from './value-objects/user-id.vo.js';

// Puerto de repositorio de las sesiones del personal; la implementación vive en infrastructure/persistence.
export interface StaffSessionsRepository {
  // Guarda la sesión SOLO si la persona sigue con la contraseña que se comprobó (`verifiedPassword`):
  // si la cambiaron entre medio, no guarda nada y devuelve `false`. Después borra las sesiones que
  // llevan más de 90 días sin uso, de cualquier persona, con la hora de `session.createdAt`.
  open(session: StaffSession, verifiedPassword: PasswordHash): Promise<boolean>;
  find(id: string): Promise<StaffSession | null>;
  // Anota el último uso; nunca atrasa la hora que ya está guardada.
  renew(id: string, at: Date): Promise<void>;
  close(id: string): Promise<void>;
  closeAllOf(userId: UserId): Promise<void>;
}

export const STAFF_SESSIONS_REPOSITORY = Symbol('StaffSessionsRepository');

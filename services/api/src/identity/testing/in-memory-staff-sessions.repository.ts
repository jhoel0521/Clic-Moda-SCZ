import { STAFF_SESSION_IDLE_MS, StaffSession } from '../domain/entities/staff-session.entity.js';
import type { StaffSessionsRepository } from '../domain/staff-sessions.repository.port.js';
import type { PasswordHash } from '../domain/value-objects/password-hash.vo.js';
import type { UserId } from '../domain/value-objects/user-id.vo.js';
import type { InMemoryUsersRepository } from './in-memory-users.repository.js';

const copyOf = (session: StaffSession, lastUsedAt = session.lastUsedAt): StaffSession =>
  StaffSession.rehydrate({
    id: session.id,
    keyHash: session.keyHash,
    userId: session.userId,
    createdAt: session.createdAt,
    lastUsedAt,
  });

// Fake en memoria del puerto: lo usan las pruebas de aplicación. La prueba de contrato garantiza que
// se comporta igual que la implementación real con Postgres. Se engancha a los usuarios en memoria
// para comprobar la huella de la contraseña al abrir y para que cambiar la contraseña cierre las
// sesiones, como hace `replacePassword` con Postgres.
export class InMemoryStaffSessionsRepository implements StaffSessionsRepository {
  private readonly store = new Map<string, StaffSession>();

  constructor(private readonly users: InMemoryUsersRepository) {
    users.onPasswordReplaced((userId) => this.closeAllOf(userId));
  }

  async open(session: StaffSession, verifiedPassword: PasswordHash): Promise<boolean> {
    const user = await this.users.findById(session.userId);
    if (user?.passwordHash?.value !== verifiedPassword.value) return false;
    this.store.set(session.id, copyOf(session));
    const cutoff = session.createdAt.getTime() - STAFF_SESSION_IDLE_MS;
    for (const [id, own] of this.store) {
      if (own.lastUsedAt.getTime() <= cutoff) this.store.delete(id);
    }
    return true;
  }

  async find(id: string): Promise<StaffSession | null> {
    const found = this.store.get(id);
    return found ? copyOf(found) : null;
  }

  async renew(id: string, at: Date): Promise<void> {
    const found = this.store.get(id);
    if (found && found.lastUsedAt.getTime() < at.getTime()) this.store.set(id, copyOf(found, at));
  }

  async close(id: string): Promise<void> {
    this.store.delete(id);
  }

  async closeAllOf(userId: UserId): Promise<void> {
    for (const [id, own] of this.store) {
      if (own.userId.equals(userId)) this.store.delete(id);
    }
  }

  // Cuántas sesiones hay guardadas (para las pruebas).
  get size(): number {
    return this.store.size;
  }
}

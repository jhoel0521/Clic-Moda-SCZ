import {
  type ApiKeyRecord,
  type ApiKeySession,
  ApiKeyProvider,
  AuthenticationRegistry,
  type AuthenticationResult,
} from '@nestjs/authentication';
import { type ExecutionContext, Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import { renewalDue, STAFF_SESSION_IDLE_MS } from '../../domain/entities/staff-session.entity.js';
import type { User } from '../../domain/entities/user.entity.js';
import {
  STAFF_SESSIONS_REPOSITORY,
  type StaffSessionsRepository,
} from '../../domain/staff-sessions.repository.port.js';
import { USERS_REPOSITORY, type UsersRepository } from '../../domain/users.repository.port.js';

// Prefijo de la clave: `staff_<id>_<secreto>`. Un JWT de antes no lo lleva y recibe 401 (D2).
export const STAFF_KEY_PREFIX = 'staff';

// Lee la sesión del personal de cada petición (`Authorization: Bearer staff_...`). Usa la clave del
// paquete: 256 bits al azar, solo se guarda su SHA-256 y se compara en tiempo constante. Registrado con
// el orden 0 (el de las clientas usa 1).
@Injectable()
export class StaffSessionAuth extends ApiKeyProvider<User> {
  private readonly logger = new Logger(StaffSessionAuth.name);

  constructor(
    @Inject(STAFF_SESSIONS_REPOSITORY) private readonly sessions: StaffSessionsRepository,
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    registry: AuthenticationRegistry
  ) {
    // Sin este `now`, el paquete usa `Date.now` y un reloj de prueba no cambiaría el vencimiento.
    super({ prefix: STAFF_KEY_PREFIX, now: () => clock.now().getTime() });
    registry.registerProvider(this);
  }

  // La sesión y la persona con sus roles ACTUALES. Sin sesión, sin persona o sin roles: null. El
  // paquete rechaza la clave vencida. NUNCA renueva aquí: todavía no se sabe si el secreto es bueno, y
  // quien conozca solo el id podría mantener viva una sesión ajena.
  protected async findKey(id: string): Promise<ApiKeyRecord<User> | null> {
    const session = await this.sessions.find(id);
    const user = session ? await this.users.findById(session.userId) : null;
    if (!session || !user || user.roles.length === 0) return null;
    return { hash: session.keyHash, user, expiresAt: session.expiresAt() };
  }

  override async authenticate(
    context: ExecutionContext
  ): Promise<AuthenticationResult<User, ApiKeySession> | null> {
    const result = await super.authenticate(context);
    // Solo aquí, con el secreto ya comprobado, se anota el uso.
    const session = result?.session;
    if (session?.expiresAt) await this.renewIfDue(session.keyId, session.expiresAt);
    return result;
  }

  // Si falla la escritura, la petición sigue: se registra un aviso sin la clave.
  private async renewIfDue(keyId: string, expiresAt: Date): Promise<void> {
    const lastUsedAt = new Date(expiresAt.getTime() - STAFF_SESSION_IDLE_MS);
    const now = this.clock.now();
    if (!renewalDue(lastUsedAt, now)) return;
    try {
      await this.sessions.renew(keyId, now);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'error desconocido';
      this.logger.warn(`No se pudo anotar el último uso de una sesión del personal: ${reason}`);
    }
  }
}

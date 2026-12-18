import type { UserId } from '../value-objects/user-id.vo.js';

// Una sesión del personal se cierra sin uso a los 90 días (D3).
export const STAFF_SESSION_IDLE_MS = 90 * 24 * 60 * 60 * 1000;

// El último uso se escribe como mucho una vez por hora: evita una escritura por cada consulta.
export const RENEW_AFTER_MS = 60 * 60 * 1000;

// Pasó una hora o más desde el último uso guardado.
export const renewalDue = (lastUsedAt: Date, now: Date): boolean =>
  now.getTime() - lastUsedAt.getTime() >= RENEW_AFTER_MS;

export interface StaffSessionProps {
  id: string;
  keyHash: string;
  userId: UserId;
  createdAt: Date;
  lastUsedAt: Date;
}

export interface NewStaffSession {
  id: string;
  keyHash: string;
  userId: UserId;
  now: Date;
}

// Entidad: una entrada de una persona del personal en un dispositivo. Guarda el SHA-256 de la clave
// (nunca la clave) y la hora del último uso.
export class StaffSession {
  private constructor(private readonly props: StaffSessionProps) {}

  static open(input: NewStaffSession): StaffSession {
    return new StaffSession({
      id: input.id,
      keyHash: input.keyHash,
      userId: input.userId,
      createdAt: input.now,
      lastUsedAt: input.now,
    });
  }

  // Reconstruye una sesión ya guardada (la usan los repositorios).
  static rehydrate(props: StaffSessionProps): StaffSession {
    return new StaffSession(props);
  }

  get id(): string {
    return this.props.id;
  }

  get keyHash(): string {
    return this.props.keyHash;
  }

  get userId(): UserId {
    return this.props.userId;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get lastUsedAt(): Date {
    return this.props.lastUsedAt;
  }

  // Último uso más 90 días.
  expiresAt(): Date {
    return new Date(this.props.lastUsedAt.getTime() + STAFF_SESSION_IDLE_MS);
  }

  // Vencida desde el instante exacto de `expiresAt()`, como la juzga el paquete de autenticación.
  isExpiredAt(now: Date): boolean {
    return now.getTime() >= this.expiresAt().getTime();
  }
}

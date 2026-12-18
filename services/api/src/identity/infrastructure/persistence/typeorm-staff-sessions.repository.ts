import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { STAFF_SESSION_IDLE_MS, StaffSession } from '../../domain/entities/staff-session.entity.js';
import type { StaffSessionsRepository } from '../../domain/staff-sessions.repository.port.js';
import type { PasswordHash } from '../../domain/value-objects/password-hash.vo.js';
import { UserId } from '../../domain/value-objects/user-id.vo.js';

interface StaffSessionRow {
  id: string;
  key_hash: string;
  user_id: string;
  created_at: Date;
  last_used_at: Date;
}

const toDomain = (row: StaffSessionRow): StaffSession =>
  StaffSession.rehydrate({
    id: row.id,
    keyHash: row.key_hash,
    userId: UserId.of(row.user_id),
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  });

const insertParams = (session: StaffSession, verifiedPassword: PasswordHash): unknown[] => [
  session.id,
  session.keyHash,
  session.userId.value,
  session.createdAt,
  verifiedPassword.value,
];

// Guarda la sesión solo si la persona sigue con la contraseña que se comprobó (D6). `FOR SHARE` la
// mantiene así hasta el final de la transacción; si el cambio de contraseña fue primero, el `INSERT`
// espera, vuelve a mirar la huella y no encuentra fila.
const INSERT_IF_PASSWORD_UNCHANGED = `
  WITH inserted AS (
    INSERT INTO staff_sessions (id, key_hash, user_id, created_at, last_used_at)
    SELECT $1::text, $2::text, id, $4::timestamptz, $4::timestamptz
    FROM users WHERE id = $3::uuid AND password_hash = $5::text FOR SHARE
    RETURNING id
  ) SELECT count(*)::int AS n FROM inserted`;

// Borra las vencidas. Salta las filas ocupadas: son de cualquier persona, y esperarlas podría cruzarse
// con otro cambio de contraseña (D6).
const PRUNE_STAFF_SESSIONS = `
  DELETE FROM staff_sessions WHERE id IN (
    SELECT id FROM staff_sessions WHERE last_used_at <= $1 FOR UPDATE SKIP LOCKED)`;

// Sesiones del personal sobre Postgres (D3, D6).
@Injectable()
export class TypeOrmStaffSessionsRepository implements StaffSessionsRepository {
  constructor(private readonly dataSource: DataSource) {}

  // Primero inserta y después borra las vencidas, en la misma transacción: así esta operación y
  // `replacePassword` toman `users` antes que `staff_sessions` y no se bloquean entre sí.
  async open(session: StaffSession, verifiedPassword: PasswordHash): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const rows: { n: number }[] = await manager.query(
        INSERT_IF_PASSWORD_UNCHANGED,
        insertParams(session, verifiedPassword)
      );
      if (rows[0].n === 0) return false;
      const cutoff = new Date(session.createdAt.getTime() - STAFF_SESSION_IDLE_MS);
      await manager.query(PRUNE_STAFF_SESSIONS, [cutoff]);
      return true;
    });
  }

  async find(id: string): Promise<StaffSession | null> {
    const rows: StaffSessionRow[] = await this.dataSource.query(
      'SELECT * FROM staff_sessions WHERE id = $1',
      [id]
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  // Una escritura condicional: nunca atrasa la hora guardada.
  async renew(id: string, at: Date): Promise<void> {
    await this.dataSource.query(
      'UPDATE staff_sessions SET last_used_at = $2 WHERE id = $1 AND last_used_at < $2',
      [id, at]
    );
  }

  async close(id: string): Promise<void> {
    await this.dataSource.query('DELETE FROM staff_sessions WHERE id = $1', [id]);
  }

  async closeAllOf(userId: UserId): Promise<void> {
    await this.dataSource.query('DELETE FROM staff_sessions WHERE user_id = $1', [userId.value]);
  }
}

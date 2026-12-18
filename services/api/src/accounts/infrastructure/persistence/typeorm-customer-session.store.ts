import type { SessionRecord, SessionStore } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CUSTOMER_SESSION_IDLE_DAYS } from '../external/customer-authentication.options.js';

const DAY_MS = 86_400_000;

interface SessionRow {
  id: string;
  user_id: string;
  created_at: Date;
  expires_at: Date;
  last_active_at: Date;
  mfa: string | null;
  metadata: Record<string, unknown> | null;
}

// El contrato del paquete pide campos opcionales ausentes (undefined), nunca null.
const toRecord = (row: SessionRow): SessionRecord => ({
  id: row.id,
  userId: row.user_id,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  lastActiveAt: row.last_active_at,
  ...(row.mfa ? { mfa: row.mfa as 'pending' | 'verified' } : {}),
  ...(row.metadata ? { metadata: row.metadata } : {}),
});

const INSERT_SESSION = `
  INSERT INTO customer_sessions (id, user_id, created_at, expires_at, last_active_at, mfa, metadata)
  VALUES ($1, $2, $3, $4, $5, $6, $7)`;

const MARK_SIGN_IN = 'UPDATE customer_accounts SET last_sign_in_at = $1 WHERE id::text = $2';

// Borra las vencidas por el tope fijo o por llevar más de 365 días sin uso. Salta las filas ocupadas:
// una sesión que otra operación está cerrando o usando no hace esperar a esta (D11).
const PRUNE_SESSIONS = `
  DELETE FROM customer_sessions WHERE id IN (
    SELECT id FROM customer_sessions
    WHERE expires_at <= $1 OR last_active_at < $2
    FOR UPDATE SKIP LOCKED)`;

// Anota el uso en la sesión y, hacia adelante, en la cuenta, en UNA sentencia. La cuenta ocupada se
// salta (`SKIP LOCKED`): cambiar la contraseña y tomar la cuenta con Google la bloquean antes de
// borrar las sesiones, y esperarla cortaría una de las dos por interbloqueo (D12).
const TOUCH_SESSION = `
  WITH touched AS (
    UPDATE customer_sessions SET last_active_at = $2
    WHERE id = $1 AND last_active_at < $2 RETURNING user_id
  )
  UPDATE customer_accounts SET last_sign_in_at = $2
  WHERE id IN (
    SELECT a.id FROM customer_accounts a JOIN touched t ON a.id::text = t.user_id
    WHERE a.last_sign_in_at < $2
    FOR UPDATE OF a SKIP LOCKED
  )`;

// Almacén de sesiones de clientas sobre Postgres. Las operaciones sensibles son UNA sola sentencia.
@Injectable()
export class TypeOrmCustomerSessionStore implements SessionStore {
  constructor(private readonly dataSource: DataSource) {}

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const rows: SessionRow[] = await this.dataSource.query(
      'SELECT * FROM customer_sessions WHERE id = $1',
      [id]
    );
    return rows[0] ? toRecord(rows[0]) : undefined;
  }

  // En una transacción y en este orden (D11): anota en la cuenta su último ingreso, borra las vencidas
  // (con la hora del servicio, no la de la base) y crea la sesión. Toma la cuenta antes que las
  // sesiones, como los demás caminos. Si algo falla, la sesión no se crea. Un `userId` que no es una
  // cuenta no actualiza nada.
  async createSession(record: SessionRecord): Promise<void> {
    const idleCutoff = new Date(record.createdAt.getTime() - CUSTOMER_SESSION_IDLE_DAYS * DAY_MS);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(MARK_SIGN_IN, [record.createdAt, record.userId]);
      await manager.query(PRUNE_SESSIONS, [record.createdAt, idleCutoff]);
      await manager.query(INSERT_SESSION, [
        ...[record.id, record.userId, record.createdAt, record.expiresAt, record.lastActiveAt],
        ...[record.mfa ?? null, record.metadata ? JSON.stringify(record.metadata) : null],
      ]);
    });
  }

  // Solo si la sesión existe y solo hacia adelante: una escritura condicional (D12). Una sesión cuyo
  // `userId` no es una cuenta solo mueve su propia hora.
  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    await this.dataSource.query(TOUCH_SESSION, [id, lastActiveAt]);
  }

  // `true` solo para UNA de varias llamadas: es un borrado condicional con su conteo.
  async deleteSession(id: string): Promise<boolean> {
    const rows: { n: number }[] = await this.dataSource.query(
      `WITH gone AS (DELETE FROM customer_sessions WHERE id = $1 RETURNING id)
       SELECT count(*)::int AS n FROM gone`,
      [id]
    );
    return rows[0].n === 1;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows: SessionRow[] = await this.dataSource.query(
      'SELECT * FROM customer_sessions WHERE user_id = $1',
      [userId]
    );
    return rows.map(toRecord);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.dataSource.query('DELETE FROM customer_sessions WHERE user_id = $1', [userId]);
  }
}

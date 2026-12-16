import type { SessionRecord, SessionStore } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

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

  // En una transacción: borra las vencidas (con la hora del servicio, no la de la base) para acotar la tabla,
  // crea la sesión y anota en la cuenta su último ingreso (D4). Si algo falla, la sesión no se crea. Un
  // `userId` que no es una cuenta no actualiza nada.
  async createSession(record: SessionRecord): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query('DELETE FROM customer_sessions WHERE expires_at <= $1', [
        record.createdAt,
      ]);
      await manager.query(INSERT_SESSION, [
        ...[record.id, record.userId, record.createdAt, record.expiresAt, record.lastActiveAt],
        ...[record.mfa ?? null, record.metadata ? JSON.stringify(record.metadata) : null],
      ]);
      await manager.query(MARK_SIGN_IN, [record.createdAt, record.userId]);
    });
  }

  // Solo si la sesión existe y solo hacia adelante: una escritura condicional.
  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    await this.dataSource.query(
      'UPDATE customer_sessions SET last_active_at = $2 WHERE id = $1 AND last_active_at < $2',
      [id, lastActiveAt]
    );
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

import type { OidcStateStore, OidcTransaction } from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

// Entradas con Google pendientes que se conservan, en total y no por proveedor (D12).
export const MAX_PENDING_GOOGLE_LOGINS = 500;

interface OidcRow {
  state: string;
  provider: string;
  nonce: string | null;
  code_verifier: string;
  redirect_to: string | null;
  created_at: Date;
  expires_at: Date;
  link_user_id: string | null;
  link_session_id: string | null;
}

const toTransaction = (row: OidcRow): OidcTransaction => ({
  state: row.state,
  provider: row.provider,
  codeVerifier: row.code_verifier,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  ...(row.nonce ? { nonce: row.nonce } : {}),
  ...(row.redirect_to ? { redirectTo: row.redirect_to } : {}),
  ...(row.link_user_id && row.link_session_id
    ? { link: { userId: row.link_user_id, sessionId: row.link_session_id } }
    : {}),
});

// Almacén de entradas con Google sobre Postgres: se consumen una sola vez y la tabla está acotada.
@Injectable()
export class TypeOrmCustomerOidcStateStore implements OidcStateStore {
  constructor(private readonly dataSource: DataSource) {}

  async saveOidcState(transaction: OidcTransaction): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO customer_oidc_logins
         (state, provider, nonce, code_verifier, redirect_to, created_at, expires_at,
          link_user_id, link_session_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        transaction.state,
        transaction.provider,
        transaction.nonce ?? null,
        transaction.codeVerifier,
        transaction.redirectTo ?? null,
        transaction.createdAt,
        transaction.expiresAt,
        transaction.link?.userId ?? null,
        transaction.link?.sessionId ?? null,
      ]
    );
    await this.trim(transaction.createdAt);
  }

  // Un `DELETE … RETURNING` atómico: de varias llamadas a la vez, solo una recibe el registro.
  async consumeOidcState(state: string): Promise<OidcTransaction | undefined> {
    const rows: OidcRow[] = await this.dataSource.query(
      `WITH taken AS (DELETE FROM customer_oidc_logins WHERE state = $1 RETURNING *)
       SELECT * FROM taken`,
      [state]
    );
    return rows[0] ? toTransaction(rows[0]) : undefined;
  }

  // Borra los vencidos y, pasado el tope, los que vencen primero.
  private async trim(now: Date): Promise<void> {
    await this.dataSource.query('DELETE FROM customer_oidc_logins WHERE expires_at <= $1', [now]);
    await this.dataSource.query(
      `DELETE FROM customer_oidc_logins WHERE state IN (
         SELECT state FROM customer_oidc_logins ORDER BY expires_at DESC, state OFFSET $1)`,
      [MAX_PENDING_GOOGLE_LOGINS]
    );
  }
}

import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type {
  CustomerAccountsRepository,
  ProfileChanges,
} from '../../domain/customer-accounts.repository.port.js';
import { CustomerAccount } from '../../domain/entities/customer-account.entity.js';
import { EmailTakenError, PhoneAlreadyValidatedError } from '../../domain/errors/account.errors.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { AccountName } from '../../domain/value-objects/account-name.vo.js';
import { AccountPhone } from '../../domain/value-objects/account-phone.vo.js';

interface AccountRow {
  id: string;
  email: string;
  email_verified_at: Date | null;
  name: string | null;
  phone: string | null;
  phone_validated_at: Date | null;
  phone_validated_by: string | null;
  password_hash: string | null;
  google_subject: string | null;
  created_at: Date;
  updated_at: Date;
}

const toDomain = (row: AccountRow): CustomerAccount =>
  CustomerAccount.restore({
    id: row.id,
    email: AccountEmail.of(row.email),
    emailVerifiedAt: row.email_verified_at,
    name: row.name === null ? null : AccountName.of(row.name),
    phone: row.phone === null ? null : AccountPhone.of(row.phone),
    phoneValidatedAt: row.phone_validated_at,
    phoneValidatedBy: row.phone_validated_by,
    passwordHash: row.password_hash,
    googleSubject: row.google_subject,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

const COLUMNS = `id, email, email_verified_at, name, phone, phone_validated_at, phone_validated_by,
  password_hash, google_subject, created_at, updated_at`;

// `UPDATE … RETURNING` devuelve `[filas, cuenta]` en TypeORM: envuelto en un CTE devuelve las filas.
const returning = (update: string): string =>
  `WITH changed AS (${update} RETURNING ${COLUMNS}) SELECT ${COLUMNS} FROM changed`;

interface PgError {
  code?: string;
  constraint?: string;
  driverError?: { code?: string; constraint?: string };
}

// El nombre de la restricción única violada, o null si el error es otro.
function uniqueViolation(error: unknown): string | null {
  const pg = error as PgError;
  const code = pg.driverError?.code ?? pg.code;
  return code === '23505' ? (pg.driverError?.constraint ?? pg.constraint ?? '') : null;
}

const TAKEN_BY = ['UQ_customer_accounts_email', 'UQ_customer_accounts_google_subject'];

@Injectable()
export class TypeOrmCustomerAccountsRepository implements CustomerAccountsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async create(input: {
    email: AccountEmail;
    passwordHash: string;
    now: Date;
  }): Promise<CustomerAccount> {
    return this.insert(
      `INSERT INTO customer_accounts (id, email, password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $4) RETURNING ${COLUMNS}`,
      [randomUUID(), input.email.value, input.passwordHash, input.now]
    );
  }

  async createFromGoogle(input: {
    email: AccountEmail;
    name: AccountName | null;
    subject: string;
    now: Date;
  }): Promise<CustomerAccount> {
    return this.insert(
      `INSERT INTO customer_accounts
         (id, email, name, google_subject, email_verified_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $5, $5) RETURNING ${COLUMNS}`,
      [randomUUID(), input.email.value, input.name?.value ?? null, input.subject, input.now]
    );
  }

  async findById(id: string): Promise<CustomerAccount | null> {
    return this.one(`SELECT ${COLUMNS} FROM customer_accounts WHERE id = $1`, [id]);
  }

  async findByEmail(email: AccountEmail): Promise<CustomerAccount | null> {
    return this.one(`SELECT ${COLUMNS} FROM customer_accounts WHERE email = $1`, [email.value]);
  }

  async findByGoogleSubject(subject: string): Promise<CustomerAccount | null> {
    const sql = `SELECT ${COLUMNS} FROM customer_accounts WHERE google_subject = $1`;
    return this.one(sql, [subject]);
  }

  async attachGoogle(id: string, subject: string): Promise<CustomerAccount | null> {
    const sql = returning(
      'UPDATE customer_accounts SET google_subject = $2, updated_at = now() WHERE id = $1'
    );
    return this.guardedUpdate(this.dataSource, sql, [id, subject]);
  }

  async takeOverForGoogle(id: string, subject: string, now: Date): Promise<CustomerAccount | null> {
    return this.dataSource.transaction(async (manager) => {
      const taken = await this.guardedUpdate(manager, TAKE_OVER, [id, subject, now]);
      if (taken) await this.dropSessionsAndLinks(manager, id);
      return taken;
    });
  }

  async updateProfile(
    id: string,
    changes: ProfileChanges,
    now: Date
  ): Promise<CustomerAccount | null> {
    return this.dataSource.transaction(async (manager) => {
      const rows: { phone: string | null }[] = await manager.query(
        'SELECT phone FROM customer_accounts WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (!rows.length) return null;
      const newPhone = changes.phone?.value ?? null;
      const phoneChanged = newPhone !== null && newPhone !== rows[0].phone;
      const params = [id, changes.name?.value ?? null, newPhone, phoneChanged, now];
      const [row]: AccountRow[] = await manager.query(PROFILE_UPDATE, params);
      if (phoneChanged) await this.dropLinks(manager, id);
      return toDomain(row);
    });
  }

  async setPasswordHash(id: string, hash: string): Promise<void> {
    await this.dataSource.query(
      'UPDATE customer_accounts SET password_hash = $2, updated_at = now() WHERE id = $1',
      [id, hash]
    );
  }

  async validatePhone(
    id: string,
    input: { by: string; now: Date }
  ): Promise<CustomerAccount | null> {
    const sql = returning(
      `UPDATE customer_accounts SET phone_validated_at = $3, phone_validated_by = $2, updated_at = $3
       WHERE id = $1 AND phone IS NOT NULL`
    );
    try {
      return await this.guardedUpdate(this.dataSource, sql, [id, input.by, input.now], false);
    } catch (error) {
      if (uniqueViolation(error) !== 'UQ_customer_accounts_validated_phone') throw error;
      throw await this.phoneOwnerError(id, error);
    }
  }

  async search(q: string, limit: number): Promise<CustomerAccount[]> {
    const rows: AccountRow[] = await this.dataSource.query(
      `SELECT ${COLUMNS} FROM customer_accounts WHERE email = $1 OR phone = $1
       ORDER BY created_at DESC, id LIMIT $2`,
      [q, limit]
    );
    return rows.map(toDomain);
  }

  async countCreatedSince(from: Date): Promise<number> {
    const rows: { n: number }[] = await this.dataSource.query(
      'SELECT count(*)::int AS n FROM customer_accounts WHERE created_at >= $1',
      [from]
    );
    return rows[0].n;
  }

  async delete(id: string): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query('DELETE FROM customer_sessions WHERE user_id = $1', [id]);
      const rows: { n: number }[] = await manager.query(
        `WITH gone AS (DELETE FROM customer_accounts WHERE id = $1 RETURNING id)
         SELECT count(*)::int AS n FROM gone`,
        [id]
      );
      return rows[0].n === 1;
    });
  }

  private async one(sql: string, params: unknown[]): Promise<CustomerAccount | null> {
    const rows: AccountRow[] = await this.dataSource.query(sql, params);
    return rows.length ? toDomain(rows[0]) : null;
  }

  private async insert(sql: string, params: unknown[]): Promise<CustomerAccount> {
    try {
      const rows: AccountRow[] = await this.dataSource.query(sql, params);
      return toDomain(rows[0]);
    } catch (error) {
      if (TAKEN_BY.includes(uniqueViolation(error) ?? '')) throw new EmailTakenError();
      throw error;
    }
  }

  // Una actualización de una cuenta; el identificador de Google repetido es «ocupado».
  private async guardedUpdate(
    runner: Pick<EntityManager, 'query'>,
    sql: string,
    params: unknown[],
    mapTaken = true
  ): Promise<CustomerAccount | null> {
    try {
      const rows: AccountRow[] = await runner.query(sql, params);
      return rows.length ? toDomain(rows[0]) : null;
    } catch (error) {
      if (mapTaken && TAKEN_BY.includes(uniqueViolation(error) ?? '')) throw new EmailTakenError();
      throw error;
    }
  }

  // La lectura va fuera de la sentencia que falló: nombra a la cuenta que ya tiene el número.
  private async phoneOwnerError(id: string, original: unknown): Promise<Error> {
    const rows: { email: string }[] = await this.dataSource.query(
      `SELECT o.email FROM customer_accounts o JOIN customer_accounts me ON me.phone = o.phone
       WHERE me.id = $1 AND o.id <> $1 AND o.phone_validated_at IS NOT NULL`,
      [id]
    );
    return rows.length ? new PhoneAlreadyValidatedError(rows[0].email) : (original as Error);
  }

  private async dropSessionsAndLinks(manager: EntityManager, id: string): Promise<void> {
    await manager.query('DELETE FROM customer_sessions WHERE user_id = $1', [id]);
    await this.dropLinks(manager, id);
  }

  private async dropLinks(manager: EntityManager, id: string): Promise<void> {
    await manager.query(
      'DELETE FROM customer_password_resets WHERE account_id = $1 AND used_at IS NULL',
      [id]
    );
  }
}

const TAKE_OVER = returning(
  `UPDATE customer_accounts SET google_subject = $2, email_verified_at = $3, password_hash = NULL,
     phone = NULL, phone_validated_at = NULL, phone_validated_by = NULL, updated_at = $3
   WHERE id = $1`
);

const PROFILE_UPDATE = returning(
  `UPDATE customer_accounts SET
     name = COALESCE($2, name),
     phone = COALESCE($3, phone),
     phone_validated_at = CASE WHEN $4::boolean THEN NULL ELSE phone_validated_at END,
     phone_validated_by = CASE WHEN $4::boolean THEN NULL ELSE phone_validated_by END,
     updated_at = $5
   WHERE id = $1`
);

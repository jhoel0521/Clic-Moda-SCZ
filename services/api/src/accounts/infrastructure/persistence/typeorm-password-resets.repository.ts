import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { PasswordResetsRepository } from '../../domain/password-resets.repository.port.js';

const THIRTY_DAYS_MS = 30 * 24 * 3_600_000;

// La marca de «usado» es UNA escritura condicional: de dos usos a la vez gana uno solo.
const MARK_USED = `
  WITH used AS (
    UPDATE customer_password_resets SET used_at = $2
    WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
    RETURNING account_id
  ) SELECT account_id FROM used`;

interface IssueInput {
  accountId: string;
  tokenHash: string;
  createdBy: string;
  expiresAt: Date;
  now: Date;
}

const INSERT_LINK = `INSERT INTO customer_password_resets
  (id, token_hash, account_id, created_by, expires_at, created_at)
  VALUES ($1, $2, $3, $4, $5, $6)`;

const insertParams = (input: IssueInput): unknown[] => [
  randomUUID(),
  input.tokenHash,
  input.accountId,
  input.createdBy,
  input.expiresAt,
  input.now,
];

@Injectable()
export class TypeOrmPasswordResetsRepository implements PasswordResetsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async issue(input: IssueInput): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        'DELETE FROM customer_password_resets WHERE account_id = $1 AND used_at IS NULL',
        [input.accountId]
      );
      await manager.query('DELETE FROM customer_password_resets WHERE expires_at < $1', [
        new Date(input.now.getTime() - THIRTY_DAYS_MS),
      ]);
      await manager.query(INSERT_LINK, insertParams(input));
    });
  }

  async consume(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
  }): Promise<string | null> {
    return this.dataSource.transaction(async (manager) => {
      const used: { account_id: string }[] = await manager.query(MARK_USED, [
        input.tokenHash,
        input.now,
      ]);
      if (!used.length) return null;
      const accountId = used[0].account_id;
      await manager.query(
        'UPDATE customer_accounts SET password_hash = $2, updated_at = $3 WHERE id = $1',
        [accountId, input.passwordHash, input.now]
      );
      await manager.query('DELETE FROM customer_sessions WHERE user_id = $1', [accountId]);
      return accountId;
    });
  }
}

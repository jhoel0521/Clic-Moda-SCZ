import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// Modelo de persistencia de `customer_password_resets`: guarda el hash del token, nunca el token.
@Entity({ name: 'customer_password_resets' })
export class PasswordResetOrmEntity {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Index('UQ_customer_password_resets_token', { unique: true })
  @Column({ name: 'token_hash', type: 'char', length: 64 })
  tokenHash!: string;

  @Index('IDX_customer_password_resets_account')
  @Column({ name: 'account_id', type: 'uuid' })
  accountId!: string;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt!: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

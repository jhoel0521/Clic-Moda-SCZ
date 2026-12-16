import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// Modelo de persistencia de `customer_accounts`; nunca entra al dominio (lo mapea el repositorio).
@Entity({ name: 'customer_accounts' })
export class CustomerAccountOrmEntity {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Index('UQ_customer_accounts_email', { unique: true })
  @Column({ type: 'varchar', length: 254 })
  email!: string;

  @Column({ name: 'email_verified_at', type: 'timestamptz', nullable: true })
  emailVerifiedAt!: Date | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  name!: string | null;

  @Index('IDX_customer_accounts_phone')
  @Column({ type: 'varchar', length: 16, nullable: true })
  phone!: string | null;

  @Column({ name: 'phone_validated_at', type: 'timestamptz', nullable: true })
  phoneValidatedAt!: Date | null;

  @Column({ name: 'phone_validated_by', type: 'uuid', nullable: true })
  phoneValidatedBy!: string | null;

  @Column({ name: 'password_hash', type: 'text', nullable: true })
  passwordHash!: string | null;

  @Index('UQ_customer_accounts_google_subject', { unique: true })
  @Column({ name: 'google_subject', type: 'varchar', length: 255, nullable: true })
  googleSubject!: string | null;

  @Index('IDX_customer_accounts_created')
  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

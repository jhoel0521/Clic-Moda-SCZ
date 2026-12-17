import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// Almacén `sessions` del paquete de autenticación para clientas. `id` es el SHA-256 del token de la
// cookie (nunca el token). Sin clave foránea: la suite del paquete crea sesiones de usuarios que no
// existen. `extra` del registro nunca se guarda.
@Entity({ name: 'customer_sessions' })
export class CustomerSessionOrmEntity {
  @PrimaryColumn({ type: 'text' })
  id!: string;

  @Index('IDX_customer_sessions_user')
  @Column({ name: 'user_id', type: 'text' })
  userId!: string;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Index('IDX_customer_sessions_expires')
  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Index('IDX_customer_sessions_last_active')
  @Column({ name: 'last_active_at', type: 'timestamptz' })
  lastActiveAt!: Date;

  @Column({ type: 'text', nullable: true })
  mfa!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata!: Record<string, unknown> | null;
}

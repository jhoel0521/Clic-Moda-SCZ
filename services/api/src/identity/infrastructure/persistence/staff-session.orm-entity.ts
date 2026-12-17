import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { UserOrmEntity } from './user.orm-entity.js';

// Modelo de persistencia de la sesión del personal (D4). `id` es la parte pública de la clave y
// `key_hash`, el SHA-256 de la clave completa: la clave nunca se guarda. Borrar a la persona borra
// sus sesiones.
@Entity({ name: 'staff_sessions' })
export class StaffSessionOrmEntity {
  @PrimaryColumn({ type: 'text' })
  id!: string;

  @Column({ name: 'key_hash', type: 'text' })
  keyHash!: string;

  @Index('IDX_staff_sessions_user')
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Index('IDX_staff_sessions_last_used')
  @Column({ name: 'last_used_at', type: 'timestamptz' })
  lastUsedAt!: Date;

  @ManyToOne(() => UserOrmEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_staff_sessions_user' })
  user!: Relation<UserOrmEntity>;
}

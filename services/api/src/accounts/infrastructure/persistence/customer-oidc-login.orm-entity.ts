import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// Almacén `oidcStates` del paquete: entradas con Google en curso, keyed por `state`.
@Entity({ name: 'customer_oidc_logins' })
export class CustomerOidcLoginOrmEntity {
  @PrimaryColumn({ type: 'text' })
  state!: string;

  @Column({ type: 'text' })
  provider!: string;

  @Column({ type: 'text', nullable: true })
  nonce!: string | null;

  @Column({ name: 'code_verifier', type: 'text' })
  codeVerifier!: string;

  @Column({ name: 'redirect_to', type: 'text', nullable: true })
  redirectTo!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Index('IDX_customer_oidc_logins_expires')
  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'link_user_id', type: 'text', nullable: true })
  linkUserId!: string | null;

  @Column({ name: 'link_session_id', type: 'text', nullable: true })
  linkSessionId!: string | null;
}

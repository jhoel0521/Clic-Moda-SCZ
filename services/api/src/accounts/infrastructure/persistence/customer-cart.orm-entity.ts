import { Column, Entity, PrimaryColumn } from 'typeorm';

// Modelo de persistencia de `customer_carts`: una fila por cuenta con sus líneas en `jsonb`.
@Entity({ name: 'customer_carts' })
export class CustomerCartOrmEntity {
  @PrimaryColumn({ name: 'account_id', type: 'uuid' })
  accountId!: string;

  @Column({ type: 'jsonb' })
  lines!: { slug: string; sku: string; units: number }[];

  @Column({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

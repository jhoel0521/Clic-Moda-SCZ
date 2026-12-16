import { Column, Entity, PrimaryColumn } from 'typeorm';

// Modelo de persistencia de `customer_wishlist_items`: clave (cuenta, producto), las dos en cascada.
@Entity({ name: 'customer_wishlist_items' })
export class WishlistItemOrmEntity {
  @PrimaryColumn({ name: 'account_id', type: 'uuid' })
  accountId!: string;

  @PrimaryColumn({ name: 'product_id', type: 'uuid' })
  productId!: string;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

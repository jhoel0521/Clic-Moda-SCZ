import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { WishlistRepository } from '../../domain/wishlist.repository.port.js';

@Injectable()
export class TypeOrmWishlistRepository implements WishlistRepository {
  constructor(private readonly dataSource: DataSource) {}

  async add(accountId: string, productId: string, now: Date): Promise<'ADDED' | 'ALREADY'> {
    const rows: { n: number }[] = await this.dataSource.query(
      `WITH added AS (
         INSERT INTO customer_wishlist_items (account_id, product_id, created_at)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING 1
       ) SELECT count(*)::int AS n FROM added`,
      [accountId, productId, now]
    );
    return rows[0].n === 1 ? 'ADDED' : 'ALREADY';
  }

  async remove(accountId: string, productId: string): Promise<void> {
    await this.dataSource.query(
      'DELETE FROM customer_wishlist_items WHERE account_id = $1 AND product_id = $2',
      [accountId, productId]
    );
  }

  async has(accountId: string, productId: string): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      'SELECT 1 FROM customer_wishlist_items WHERE account_id = $1 AND product_id = $2',
      [accountId, productId]
    );
    return rows.length > 0;
  }

  async count(accountId: string): Promise<number> {
    const rows: { n: number }[] = await this.dataSource.query(
      'SELECT count(*)::int AS n FROM customer_wishlist_items WHERE account_id = $1',
      [accountId]
    );
    return rows[0].n;
  }

  async list(accountId: string): Promise<string[]> {
    const rows: { product_id: string }[] = await this.dataSource.query(
      `SELECT product_id FROM customer_wishlist_items WHERE account_id = $1
       ORDER BY created_at DESC, product_id`,
      [accountId]
    );
    return rows.map((row) => row.product_id);
  }
}

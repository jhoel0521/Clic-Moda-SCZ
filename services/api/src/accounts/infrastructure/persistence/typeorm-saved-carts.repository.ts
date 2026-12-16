import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SavedCart } from '../../domain/entities/saved-cart.entity.js';
import type { SavedCartsRepository } from '../../domain/saved-carts.repository.port.js';

@Injectable()
export class TypeOrmSavedCartsRepository implements SavedCartsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async get(accountId: string): Promise<SavedCart> {
    const rows: { lines: { slug: string; sku: string; units: number }[] }[] =
      await this.dataSource.query('SELECT lines FROM customer_carts WHERE account_id = $1', [
        accountId,
      ]);
    return rows.length ? SavedCart.of(rows[0].lines) : SavedCart.empty();
  }

  // Una sola sentencia: la clave de la cuenta resuelve los guardados simultáneos.
  async put(accountId: string, cart: SavedCart, now: Date): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO customer_carts (account_id, lines, updated_at) VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (account_id) DO UPDATE SET lines = EXCLUDED.lines, updated_at = EXCLUDED.updated_at`,
      [accountId, JSON.stringify(cart.lines), now]
    );
  }
}

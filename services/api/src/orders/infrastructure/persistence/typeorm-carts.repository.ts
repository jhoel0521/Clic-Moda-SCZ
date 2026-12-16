import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Cart, type CartLine } from '../../domain/entities/cart.entity.js';
import type { CartsRepository } from '../../domain/carts.repository.port.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';

interface CartRow {
  code: string;
  lines: CartLine[];
  ref: string | null;
  expires_at: Date;
  consumed_at: Date | null;
  order_id: string | null;
  created_at: Date;
}

const INSERT = `
  INSERT INTO carts (code, lines, ref, expires_at, created_at) VALUES ($1, $2::jsonb, $3, $4, $5)
  ON CONFLICT (code) DO NOTHING RETURNING code`;

const PURGE_EXPIRED = `
  DELETE FROM carts WHERE ctid IN (
    SELECT ctid FROM carts WHERE expires_at <= $1 AND consumed_at IS NULL LIMIT $2)`;

const FIND_BY_CODE = `
  SELECT code, lines, ref, expires_at, consumed_at, order_id, created_at FROM carts WHERE code = $1`;

const toDomain = (row: CartRow): Cart =>
  Cart.restore({
    code: CartCode.parse(row.code),
    lines: row.lines,
    ref: row.ref === null ? null : Ref.of(row.ref),
    expiresAt: row.expires_at,
    consumedAt: row.consumed_at,
    orderId: row.order_id,
    createdAt: row.created_at,
  });

// Carritos en Postgres (D9). Consumir un código no está aquí: lo hace `OrdersRepository.create`.
@Injectable()
export class TypeOrmCartsRepository implements CartsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async insert(cart: Cart): Promise<boolean> {
    const lines = JSON.stringify(cart.lines);
    const params = [
      cart.code.value,
      lines,
      cart.ref?.value ?? null,
      cart.expiresAt,
      cart.createdAt,
    ];
    const rows: { code: string }[] = await this.dataSource.query(INSERT, params);
    return rows.length > 0;
  }

  // Con Postgres, `query` de un `DELETE` devuelve `[filas, cantidad]`.
  async purgeExpired(now: Date, limit: number): Promise<number> {
    const [, count]: [unknown, number] = await this.dataSource.query(PURGE_EXPIRED, [now, limit]);
    return count;
  }

  async findByCode(code: CartCode): Promise<Cart | null> {
    const rows: CartRow[] = await this.dataSource.query(FIND_BY_CODE, [code.value]);
    return rows.length ? toDomain(rows[0]) : null;
  }
}

import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  OrderHistoryItem,
  OrderHistoryReader,
} from '../../domain/order-history.reader.port.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface HistoryDbRow {
  kind: OrderHistoryItem['kind'];
  detail: string | null;
  done_at: Date;
  who: string;
}

// El pago (de `paid_at` y `payment_claimed_by`, con `id` 0 para quedar al final si la hora coincide) y
// cada anotación, con el nombre de la persona de `users`; si ya no existe, «Personal». Una sola consulta.
const READ = `
  SELECT h.kind, h.detail, h.done_at, COALESCE(u.name, 'Personal') AS who
  FROM (
    SELECT 'PAID'::varchar AS kind, NULL::varchar AS detail, o.paid_at AS done_at,
      o.payment_claimed_by AS done_by, 0::bigint AS id
    FROM orders o WHERE o.id = $1 AND o.paid_at IS NOT NULL
    UNION ALL
    SELECT l.kind, l.detail, l.done_at, l.done_by, l.id
    FROM order_delivery_log l WHERE l.order_id = $1
  ) h
  LEFT JOIN users u ON u.id = h.done_by
  ORDER BY h.done_at DESC, h.id DESC`;

@Injectable()
export class SqlOrderHistoryReader implements OrderHistoryReader {
  constructor(private readonly dataSource: DataSource) {}

  async read(orderId: string): Promise<OrderHistoryItem[]> {
    if (!UUID_FORMAT.test(orderId)) return [];
    const rows: HistoryDbRow[] = await this.dataSource.query(READ, [orderId]);
    return rows.map((row) => ({
      kind: row.kind,
      detail: row.detail,
      at: row.done_at,
      by: row.who,
    }));
  }
}

import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  AccountOrderRow,
  AccountOrdersReader,
} from '../../domain/account-orders.reader.port.js';
import type { DeskRowLine } from '../../domain/order-desk.reader.port.js';
import type {
  DeliveryMode,
  DeliveryStatus,
  LineStatus,
  OrderStatus,
} from '../../domain/value-objects/order-values.js';

interface PageDbRow {
  id: string;
  link_code: string;
  number: string;
  status: OrderStatus;
  delivery_mode: DeliveryMode;
  delivery_status: DeliveryStatus;
  created_at: Date;
  total: string;
}

interface LineDbRow {
  order_id: string;
  line_no: number;
  variant_id: string;
  sku: string;
  units: number;
  price_cents: number;
  status: LineStatus;
  expires_at: Date | null;
}

// Primera consulta: la página de la cuenta, con el total sin paginar. Usa `IDX_orders_account_created`.
const PAGE = `
  SELECT o.id, o.link_code, o.number, o.status, o.delivery_mode, o.delivery_status, o.created_at,
    count(*) OVER () AS total
  FROM orders o
  WHERE o.account_id = $1
  ORDER BY o.created_at DESC, o.id
  LIMIT $2 OFFSET $3`;

// Segunda consulta: las líneas de esos pedidos con el vencimiento de su reserva `ACTIVE`, si la hay.
const LINES = `
  SELECT ol.order_id, ol.line_no, ol.variant_id, ol.sku, ol.units, ol.price_cents,
    ol.reservation_status AS status, sr.expires_at
  FROM order_lines ol
  LEFT JOIN stock_reservations sr ON sr.id = ol.reservation_id AND sr.status = 'ACTIVE'
  WHERE ol.order_id = ANY($1::uuid[])
  ORDER BY ol.order_id, ol.line_no`;

// Solo cuando la página pasa del final: la consulta de la página no trae filas con el total.
const COUNT = 'SELECT count(*) AS total FROM orders WHERE account_id = $1';

const toLine = (row: LineDbRow): DeskRowLine => ({
  lineNo: row.line_no,
  variantId: row.variant_id,
  sku: row.sku,
  units: row.units,
  priceCents: row.price_cents,
  status: row.status,
});

// El menor vencimiento de las líneas con reserva activa, o nulo.
function earliest(lines: readonly LineDbRow[]): Date | null {
  const times = lines.flatMap((line) => (line.expires_at ? [line.expires_at.getTime()] : []));
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

function groupByOrder(lines: readonly LineDbRow[]): Map<string, LineDbRow[]> {
  const grouped = new Map<string, LineDbRow[]>();
  for (const line of lines)
    grouped.set(line.order_id, [...(grouped.get(line.order_id) ?? []), line]);
  return grouped;
}

function toRow(page: PageDbRow, lines: readonly LineDbRow[]): AccountOrderRow {
  return {
    ...{ id: page.id, linkCode: page.link_code, number: Number(page.number), status: page.status },
    ...{ deliveryMode: page.delivery_mode, deliveryStatus: page.delivery_status },
    createdAt: page.created_at,
    expiresAt: earliest(lines),
    lines: lines.map(toLine),
  };
}

// Historial de una cuenta con SQL de solo lectura y una cantidad fija de consultas (D11).
@Injectable()
export class SqlAccountOrdersReader implements AccountOrdersReader {
  constructor(private readonly dataSource: DataSource) {}

  async page(accountId: string, page: number, pageSize: number) {
    const offset = (page - 1) * pageSize;
    const rows: PageDbRow[] = await this.dataSource.query(PAGE, [accountId, pageSize, offset]);
    if (rows.length === 0) return { total: await this.countWhenBeyond(accountId, page), rows: [] };
    const lines: LineDbRow[] = await this.dataSource.query(LINES, [rows.map((row) => row.id)]);
    const byOrder = groupByOrder(lines);
    return {
      total: Number(rows[0]?.total),
      rows: rows.map((row) => toRow(row, byOrder.get(row.id) ?? [])),
    };
  }

  // Una página vacía después de la primera sigue diciendo cuántos pedidos tiene la cuenta.
  private async countWhenBeyond(accountId: string, page: number): Promise<number> {
    if (page === 1) return 0;
    const [row]: { total: string }[] = await this.dataSource.query(COUNT, [accountId]);
    return Number(row?.total ?? 0);
  }
}

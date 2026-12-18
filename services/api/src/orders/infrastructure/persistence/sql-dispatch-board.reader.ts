import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  BoardLine,
  BoardProblem,
  BoardRow,
  DispatchBoardReader,
} from '../../domain/dispatch-board.reader.port.js';
import type {
  DeliveryMode,
  DeliveryStatus,
  ProblemKind,
} from '../../domain/value-objects/order-values.js';

interface BoardDbRow {
  id: string;
  number: string;
  delivery_mode: DeliveryMode;
  delivery_status: DeliveryStatus;
  paid_at: Date | null;
  prepared_at: Date | null;
  sent_at: Date | null;
  pickup_at: Date | null;
  delivery_address: string | null;
  delivery_city: string | null;
  recipient_name: string | null;
  warehouse_note: string | null;
  problem_kind: ProblemKind | null;
  problem_note: string | null;
  problem_at: Date | null;
  customer_name: string | null;
  customer_phone: string;
  lines: BoardLine[];
}

// Los pares de cada línea apartados en devoluciones `PAIRS` que no están `VOID` (order-refunds D3).
const OUT_UNITS = `
  SELECT rl.order_id, rl.line_no, sum(rl.units)::int AS units
  FROM order_refund_lines rl
  JOIN order_refunds r ON r.order_id = rl.order_id AND r.refund_no = rl.refund_no
  WHERE r.kind = 'PAIRS' AND r.status <> 'VOID'
  GROUP BY rl.order_id, rl.line_no`;

// Una sola consulta (D4): primero los `$1` abiertos más recientes, con el índice parcial de los abiertos;
// después, solo a esos, la clienta y las líneas en `json_agg`, en orden de `line_no`. Nada por pedido.
// Cada línea trae los pares que salen: sus unidades menos las apartadas; las que quedan en 0 no van.
const OPEN = `
  SELECT o.id, o.number, o.delivery_mode, o.delivery_status, o.paid_at, o.prepared_at, o.sent_at,
    o.pickup_at, o.delivery_address, o.delivery_city, o.recipient_name, o.warehouse_note,
    o.problem_kind, o.problem_note, o.problem_at,
    c.name AS customer_name, c.phone AS customer_phone,
    json_agg(json_build_object('lineNo', ol.line_no, 'variantId', ol.variant_id, 'sku', ol.sku,
      'units', ol.units - COALESCE(x.units, 0)) ORDER BY ol.line_no) AS lines
  FROM (
    SELECT * FROM orders
    WHERE status = 'PAID' AND delivery_status IN ('PENDING', 'PREPARED', 'SENT')
    ORDER BY paid_at DESC, number DESC
    LIMIT $1
  ) o
  JOIN customers c ON c.id = o.customer_id
  JOIN order_lines ol ON ol.order_id = o.id
  LEFT JOIN (${OUT_UNITS}) x ON x.order_id = ol.order_id AND x.line_no = ol.line_no
  WHERE ol.units - COALESCE(x.units, 0) > 0
  GROUP BY o.id, o.number, o.delivery_mode, o.delivery_status, o.paid_at, o.prepared_at, o.sent_at,
    o.pickup_at, o.delivery_address, o.delivery_city, o.recipient_name, o.warehouse_note,
    o.problem_kind, o.problem_note, o.problem_at, c.id
  ORDER BY o.paid_at DESC, o.number DESC`;

const DELIVERED_SINCE = `
  SELECT count(*) AS delivered
  FROM orders
  WHERE status = 'PAID' AND delivery_status = 'DELIVERED' AND delivered_at >= $1`;

function problemOf(row: BoardDbRow): BoardProblem | null {
  if (row.problem_kind === null || row.problem_at === null) return null;
  return { kind: row.problem_kind, note: row.problem_note, at: row.problem_at };
}

function toRow(row: BoardDbRow): BoardRow {
  return {
    id: row.id,
    number: Number(row.number),
    deliveryMode: row.delivery_mode,
    deliveryStatus: row.delivery_status,
    paidAt: row.paid_at,
    preparedAt: row.prepared_at,
    sentAt: row.sent_at,
    pickupAt: row.pickup_at,
    deliveryAddress: row.delivery_address,
    deliveryCity: row.delivery_city,
    recipientName: row.recipient_name,
    note: row.warehouse_note,
    problem: problemOf(row),
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    lines: row.lines,
  };
}

// Lectura SQL de solo lectura del tablero (D3, D4): dos consultas fijas, cuantos pedidos haya.
@Injectable()
export class SqlDispatchBoardReader implements DispatchBoardReader {
  constructor(private readonly dataSource: DataSource) {}

  async open(limit: number): Promise<BoardRow[]> {
    const rows: BoardDbRow[] = await this.dataSource.query(OPEN, [limit]);
    return rows.map(toRow);
  }

  async deliveredSince(from: Date): Promise<number> {
    const [row]: { delivered: string }[] = await this.dataSource.query(DELIVERED_SINCE, [from]);
    return Number(row?.delivered ?? 0);
  }
}

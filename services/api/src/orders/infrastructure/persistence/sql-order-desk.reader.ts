import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { DeskSearch } from '../../domain/desk-query.js';
import type {
  DeskDelivery,
  DeskFilter,
  DeskGroup,
  DeskRefundDue,
  DeskRow,
  OrderDeskReader,
} from '../../domain/order-desk.reader.port.js';
import type {
  AttentionReason,
  DeliveryMode,
  DeliveryStatus,
  LineStatus,
  OrderSource,
  OrderStatus,
} from '../../domain/value-objects/order-values.js';

interface LineJson {
  lineNo: number;
  variantId: string;
  sku: string;
  units: number;
  priceCents: number;
  status: LineStatus;
}

interface DeskDbRow {
  id: string;
  number: string;
  status: OrderStatus;
  source: OrderSource;
  delivery_mode: DeliveryMode;
  created_at: Date;
  expires_at: Date | null;
  attention_reason: AttentionReason | null;
  payment_claimed_at: Date | null;
  paid_at: Date | null;
  delivery_status: DeliveryStatus;
  prepared_at: Date | null;
  sent_at: Date | null;
  delivered_at: Date | null;
  returned_at: Date | null;
  pickup_at: Date | null;
  delivery_address: string | null;
  delivery_city: string | null;
  recipient_name: string | null;
  phone: string;
  customer_name: string | null;
  lines: LineJson[];
  // `sum` de enteros llega como texto (`bigint`); los dos son nulos sin devoluciones `DUE`.
  refund_cents: string | null;
  refund_since: Date | null;
}

// Primera consulta: los ids de la página, ya filtrados y ordenados, con el total sin paginar.
const PAGE_IDS = (where: string, orderBy: string, limit: string, offset: string): string => `
  SELECT o.id, count(*) OVER () AS total
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  ${where}
  ORDER BY ${orderBy}
  LIMIT ${limit} OFFSET ${offset}`;

// Las devoluciones `DUE` de un pedido, siempre en subconsulta (order-refunds D3): unidas a la consulta
// de las filas, cada línea saldría una vez por devolución.
const DUE_OF = (alias: string): string =>
  `FROM order_refunds r WHERE r.order_id = ${alias}.id AND r.status = 'DUE'`;

// Segunda consulta: esos pedidos con su clienta, sus líneas, el menor vencimiento de sus reservas
// `ACTIVE` y lo que deben.
const ROWS = `
  SELECT o.id, o.number, o.status, o.source, o.delivery_mode, o.created_at, o.attention_reason,
    o.payment_claimed_at, o.paid_at, o.delivery_status, o.prepared_at, o.sent_at, o.delivered_at,
    o.returned_at, o.pickup_at, o.delivery_address, o.delivery_city, o.recipient_name, c.phone,
    c.name AS customer_name,
    (SELECT sum(r.amount_cents) ${DUE_OF('o')}) AS refund_cents,
    (SELECT min(r.opened_at) ${DUE_OF('o')}) AS refund_since,
    min(sr.expires_at) AS expires_at,
    json_agg(json_build_object('lineNo', ol.line_no, 'variantId', ol.variant_id, 'sku', ol.sku,
      'units', ol.units, 'priceCents', ol.price_cents, 'status', ol.reservation_status)
      ORDER BY ol.line_no) AS lines
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  JOIN order_lines ol ON ol.order_id = o.id
  LEFT JOIN stock_reservations sr ON sr.id = ol.reservation_id AND sr.status = 'ACTIVE'
  WHERE o.id = ANY($1::uuid[])
  GROUP BY o.id, c.id`;

const WEB_HOLD = `
  SELECT COALESCE(sum(ol.units), 0) AS pairs, count(DISTINCT o.id) AS orders
  FROM orders o
  JOIN order_lines ol ON ol.order_id = o.id
  WHERE o.source = 'WEB' AND o.status IN ('RESERVING', 'RESERVED')`;

// Cuántos pedidos deben dinero, con el índice parcial de las `DUE`.
const REFUNDS_DUE = `SELECT count(DISTINCT order_id) AS orders FROM order_refunds WHERE status = 'DUE'`;

const GROUP_FILTERS: Record<DeskGroup, string | null> = {
  awaiting: `o.status IN ('RESERVING', 'RESERVED', 'CONFIRMING')`,
  attention: 'o.attention_reason IS NOT NULL',
  refund: `EXISTS (SELECT 1 ${DUE_OF('o')})`,
  paid: `o.status = 'PAID'`,
  all: null,
};

// Sin paso de entrega, del más nuevo al más viejo.
const DEFAULT_ORDER = 'o.created_at DESC, o.number DESC';

// El grupo `refund`: la devolución `DUE` abierta hace más tiempo primero (order-refunds D3).
const OLDEST_DUE_FIRST = `(SELECT min(r.opened_at) ${DUE_OF('o')}) ASC, o.number ASC`;

interface DeliveryScope {
  where: string;
  orderBy: string;
}

// Lo que falta entregar, del pago más antiguo; lo cerrado, del cierre más nuevo (D3). Un `RETURNED` no
// tiene `delivered_at`: el cierre es el que exista de los dos.
const OLDEST_PAID_FIRST = 'o.paid_at ASC NULLS LAST, o.number ASC';
const NEWEST_CLOSE_FIRST = 'COALESCE(o.delivered_at, o.returned_at) DESC NULLS LAST, o.number DESC';

// Un solo paso de un pedido `PAID`; `status` sale de las claves fijas de `DELIVERY_FILTERS`.
const step = (status: DeliveryStatus, orderBy: string): DeliveryScope => ({
  where: `o.status = 'PAID' AND o.delivery_status = '${status}'`,
  orderBy,
});

// Varios pasos de un pedido `PAID`.
const steps = (statuses: readonly DeliveryStatus[], orderBy: string): DeliveryScope => ({
  where: `o.status = 'PAID' AND o.delivery_status IN (${statuses.map((s) => `'${s}'`).join(', ')})`,
  orderBy,
});

// Con filtro de entrega (D3, D5). El valor sale de este mapa fijo, nunca del texto de la petición.
// Un pedido sin hora va al final.
const DELIVERY_FILTERS: Record<DeskDelivery, DeliveryScope> = {
  PENDING: step('PENDING', OLDEST_PAID_FIRST),
  PREPARED: step('PREPARED', OLDEST_PAID_FIRST),
  SENT: step('SENT', OLDEST_PAID_FIRST),
  DELIVERED: step('DELIVERED', 'o.delivered_at DESC NULLS LAST, o.number DESC'),
  RETURNED: step('RETURNED', 'o.returned_at DESC NULLS LAST, o.number DESC'),
  OPEN: steps(['PENDING', 'PREPARED', 'SENT'], OLDEST_PAID_FIRST),
  CLOSED: steps(['DELIVERED', 'RETURNED'], NEWEST_CLOSE_FIRST),
};

// La condición y el orden: el paso de entrega manda sobre el grupo, y `onlyPaid` lo ignora.
function scopeOf(filter: DeskFilter): { where: string | null; orderBy: string } {
  if (filter.delivery) return DELIVERY_FILTERS[filter.delivery];
  const refund = filter.group === 'refund' && !filter.onlyPaid;
  return { where: groupCondition(filter), orderBy: refund ? OLDEST_DUE_FIRST : DEFAULT_ORDER };
}

// Las condiciones del grupo; con `onlyPaid`, el grupo se ignora y solo cuentan los pagados.
function groupCondition(filter: DeskFilter): string | null {
  return filter.onlyPaid ? GROUP_FILTERS.paid : GROUP_FILTERS[filter.group];
}

// El texto buscado como patrón `ILIKE ... ESCAPE '\'`: `\`, `%` y `_` se buscan como texto.
const likePattern = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

// La condición de la búsqueda, con su parámetro `$3` (la página usa `$1` y `$2`).
const SEARCH_TEXT = `(c.name ILIKE $3 ESCAPE '\\' OR o.recipient_name ILIKE $3 ESCAPE '\\' OR EXISTS (
    SELECT 1 FROM order_lines ol
    JOIN product_variants v ON v.id = ol.variant_id
    JOIN products p ON p.id = v.product_id
    WHERE ol.order_id = o.id AND (p.name ILIKE $3 ESCAPE '\\' OR ol.sku ILIKE $3 ESCAPE '\\')))`;

function searchCondition(search: DeskSearch): { sql: string; param: string | number } {
  if (search.kind === 'code') return { sql: 'o.number = $3', param: search.number };
  if (search.kind === 'phone')
    return { sql: `c.phone LIKE '%' || $3 || '%'`, param: search.digits };
  return { sql: SEARCH_TEXT, param: likePattern(search.text) };
}

// La hora de cada paso de entrega y la cita del recojo.
type StepTimes = Pick<DeskRow, 'preparedAt' | 'sentAt' | 'deliveredAt' | 'returnedAt' | 'pickupAt'>;

function stepTimesOf(row: DeskDbRow): StepTimes {
  return {
    preparedAt: row.prepared_at,
    sentAt: row.sent_at,
    deliveredAt: row.delivered_at,
    returnedAt: row.returned_at,
    pickupAt: row.pickup_at,
  };
}

function refundDueOf(row: DeskDbRow): DeskRefundDue | null {
  if (row.refund_cents === null || row.refund_since === null) return null;
  return { cents: Number(row.refund_cents), since: row.refund_since };
}

function toRow(row: DeskDbRow): DeskRow {
  const totalCents = row.lines.reduce((sum, line) => sum + line.units * line.priceCents, 0);
  return {
    id: row.id,
    number: Number(row.number),
    status: row.status,
    source: row.source,
    deliveryMode: row.delivery_mode,
    totalCents,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    attentionReason: row.attention_reason,
    paymentClaimedAt: row.payment_claimed_at,
    paidAt: row.paid_at,
    deliveryStatus: row.delivery_status,
    ...stepTimesOf(row),
    deliveryAddress: row.delivery_address,
    deliveryCity: row.delivery_city,
    customerPhone: row.phone,
    customerName: row.customer_name,
    recipientName: row.recipient_name,
    lines: row.lines,
    refundDue: refundDueOf(row),
  };
}

// Lectura SQL de solo lectura de los pedidos del personal, con una cantidad fija de consultas (D10).
@Injectable()
export class SqlOrderDeskReader implements OrderDeskReader {
  constructor(private readonly dataSource: DataSource) {}

  async list(filter: DeskFilter): Promise<{ rows: DeskRow[]; total: number }> {
    const conditions: string[] = [];
    const params: unknown[] = [filter.pageSize, (filter.page - 1) * filter.pageSize];
    const { where: scope, orderBy } = scopeOf(filter);
    if (scope) conditions.push(scope);
    if (filter.search) {
      const search = searchCondition(filter.search);
      conditions.push(search.sql);
      params.push(search.param);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const page: { id: string; total: string }[] = await this.dataSource.query(
      PAGE_IDS(where, orderBy, '$1', '$2'),
      params
    );
    if (page.length === 0) return { rows: [], total: 0 };
    const rows: DeskDbRow[] = await this.dataSource.query(ROWS, [page.map((p) => p.id)]);
    const byId = new Map(rows.map((row) => [row.id, toRow(row)]));
    return { rows: page.flatMap((p) => byId.get(p.id) ?? []), total: Number(page[0]?.total) };
  }

  async webHold(): Promise<{ pairs: number; orders: number }> {
    const [row]: { pairs: string; orders: string }[] = await this.dataSource.query(WEB_HOLD);
    return { pairs: Number(row?.pairs ?? 0), orders: Number(row?.orders ?? 0) };
  }

  async refundsDue(): Promise<number> {
    const [row]: { orders: string }[] = await this.dataSource.query(REFUNDS_DUE);
    return Number(row?.orders ?? 0);
  }
}

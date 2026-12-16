import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  CASES_PER_COLUMN,
  CLOSED_CASE_DAYS,
  type CaseBoard,
  type CaseBoardReader,
  type CaseRow,
  type UnclaimedCase,
} from '../../domain/case-board.reader.port.js';
import { CASE_COLUMNS, type CaseColumn } from '../../domain/case-column.js';
import { type ConversationRow, toConversation } from './conversation.rows.js';

// Los pedidos del mismo teléfono: la clienta es `customers.phone` y sus pedidos cuelgan de ella.
const HAS_ORDER = (status: string, extra = ''): string => `EXISTS (
    SELECT 1 FROM orders o JOIN customers cu ON cu.id = o.customer_id
    WHERE cu.phone = c.contact_phone AND o.status = '${status}' ${extra})`;

// Por chat, solo los hechos que deciden su columna (el mismo orden de `caseColumn`). La búsqueda de cada
// uno es de un índice: el borrador por `IDX_conversation_messages_draft` y los pedidos por
// `UQ_customers_phone` y `IDX_orders_customer_status`.
const COLUMNS = (where: string): string => `
  facts AS (
    SELECT c.id, c.state, c.state_since, c.updated_at,
      EXISTS (SELECT 1 FROM conversation_messages d
              WHERE d.conversation_id = c.id AND d.status = 'DRAFT') AS has_draft,
      ${HAS_ORDER('CONFIRMING', `AND o.attention_reason = 'SALE_NOT_APPLIED'`)} AS has_sale,
      ${HAS_ORDER('RESERVED')} AS has_held
    FROM conversations c ${where}
  ),
  cols AS (
    SELECT id, state_since, updated_at,
      CASE WHEN state = 'WAITING_PERSON' OR has_draft OR has_sale THEN 'WAITING_PERSON'
           WHEN state = 'PERSON' THEN 'PERSON'
           WHEN state = 'CLOSED' THEN 'CLOSED'
           WHEN has_held THEN 'HELD'
           ELSE 'AGENT' END AS col
    FROM facts
  ),
  sorted AS (
    SELECT id, col, state_since,
      CASE WHEN col = 'WAITING_PERSON' THEN extract(epoch FROM state_since)
           ELSE -extract(epoch FROM updated_at) END AS sort_key
    FROM cols`;

// Lo que lleva cada tarjeta, solo para las que se devuelven (50 por columna como mucho).
const DETAIL = `
  SELECT c.*, k.col, u.name AS taken_by_name,
    l.author AS last_author, l.body AS last_body,
    (l.attachment_id IS NOT NULL) AS last_has_attachment, l.created_at AS last_created_at,
    dr.id AS draft_id, sale.id AS sale_id, sale.number AS sale_number,
    held.id AS held_id, held.number AS held_number, held.total_cents AS held_total,
    held.expires_at AS held_expires_at
  FROM kept k
  JOIN conversations c ON c.id = k.id
  LEFT JOIN users u ON u.id = c.taken_by
  LEFT JOIN customers cu ON cu.phone = c.contact_phone
  LEFT JOIN LATERAL (
    SELECT m.author, m.body, m.attachment_id, m.created_at FROM conversation_messages m
    WHERE m.conversation_id = c.id ORDER BY m.seq DESC LIMIT 1
  ) l ON true
  LEFT JOIN LATERAL (
    SELECT d.id FROM conversation_messages d
    WHERE d.conversation_id = c.id AND d.status = 'DRAFT' ORDER BY d.seq DESC LIMIT 1
  ) dr ON true
  LEFT JOIN LATERAL (
    SELECT o.id, o.number FROM orders o
    WHERE o.customer_id = cu.id AND o.status = 'CONFIRMING' AND o.attention_reason = 'SALE_NOT_APPLIED'
    ORDER BY o.number LIMIT 1
  ) sale ON true
  LEFT JOIN LATERAL (
    SELECT o.id, o.number,
      (SELECT COALESCE(sum(ol.units * ol.price_cents), 0) FROM order_lines ol
       WHERE ol.order_id = o.id) AS total_cents,
      (SELECT min(sr.expires_at) FROM order_lines ol
       JOIN stock_reservations sr ON sr.id = ol.reservation_id AND sr.status = 'ACTIVE'
       WHERE ol.order_id = o.id) AS expires_at
    FROM orders o WHERE o.customer_id = cu.id AND o.status = 'RESERVED'
    ORDER BY o.number LIMIT 1
  ) held ON true`;

// El tablero en una sola sentencia: los totales por columna, las 50 primeras de cada una y el detalle de
// esas. `$1` es la hora de ahora y `$2` la columna pedida (nulo para todas). Si no hay tarjetas, igual
// vuelve una fila con los totales.
const BOARD = `
  WITH ${COLUMNS('')}
    WHERE NOT (col = 'CLOSED' AND state_since < $1::timestamptz - interval '${String(CLOSED_CASE_DAYS)} days')
  ),
  totals AS (SELECT col, count(*)::int AS n FROM sorted GROUP BY col),
  kept AS (
    SELECT id, col, sort_key FROM (
      SELECT *, row_number() OVER (PARTITION BY col ORDER BY sort_key, id) AS rn FROM sorted
    ) ranked
    WHERE rn <= ${String(CASES_PER_COLUMN)} AND ($2::text IS NULL OR col = $2)
  ),
  detail AS (${DETAIL})
  SELECT (SELECT json_object_agg(col, n) FROM totals) AS totals, d.*
  FROM (SELECT 1) one
  LEFT JOIN detail d ON true
  ORDER BY array_position(ARRAY['${CASE_COLUMNS.join("','")}']::text[], d.col),
    (SELECT sort_key FROM kept WHERE kept.id = d.id), d.id`;

// Una sola tarjeta, de cualquier edad.
const ONE = `
  WITH ${COLUMNS('WHERE c.id = $1')}
  ),
  kept AS (SELECT id, col, sort_key FROM sorted)
  ${DETAIL}`;

const UNCLAIMED = `
  SELECT id, state_since FROM conversations
  WHERE state = 'WAITING_PERSON' AND taken_by IS NULL
  ORDER BY state_since, id LIMIT 200`;

interface CaseDbRow extends ConversationRow {
  totals?: Record<string, number> | null;
  col: CaseColumn | null;
  taken_by_name: string | null;
  last_author: string | null;
  last_body: string | null;
  last_has_attachment: boolean | null;
  last_created_at: Date | null;
  draft_id: string | null;
  sale_id: string | null;
  sale_number: string | null;
  held_id: string | null;
  held_number: string | null;
  held_total: string | null;
  held_expires_at: Date | null;
}

function lastOf(row: CaseDbRow): CaseRow['last'] {
  if (!row.last_author || !row.last_created_at) return null;
  return {
    author: row.last_author,
    body: row.last_body,
    hasAttachment: row.last_has_attachment === true,
    createdAt: row.last_created_at,
  };
}

function toRow(row: CaseDbRow & { col: CaseColumn }): CaseRow {
  const held = row.held_id && {
    id: row.held_id,
    number: Number(row.held_number),
    totalCents: Number(row.held_total),
    expiresAt: row.held_expires_at,
  };
  return {
    conversation: toConversation(row),
    column: row.col,
    takenByName: row.taken_by_name,
    last: lastOf(row),
    draftId: row.draft_id,
    retainedSale: row.sale_id ? { id: row.sale_id, number: Number(row.sale_number) } : null,
    heldOrder: held || null,
  };
}

// Lectura SQL de solo lectura del tablero (D2): `conversations` con pedidos, clientas y personal.
@Injectable()
export class SqlCaseBoardReader implements CaseBoardReader {
  constructor(private readonly dataSource: DataSource) {}

  async board(now: Date, column?: CaseColumn): Promise<CaseBoard> {
    const rows: CaseDbRow[] = await this.dataSource.query(BOARD, [now, column ?? null]);
    const totals = rows[0]?.totals ?? {};
    const counts = Object.fromEntries(CASE_COLUMNS.map((c) => [c, totals[c] ?? 0])) as Record<
      CaseColumn,
      number
    >;
    const cards = rows.filter((row): row is CaseDbRow & { col: CaseColumn } => row.col !== null);
    return { counts, rows: cards.map(toRow) };
  }

  async find(conversationId: string): Promise<CaseRow | null> {
    const rows: CaseDbRow[] = await this.dataSource.query(ONE, [conversationId]);
    const row = rows[0];
    return row?.col ? toRow({ ...row, col: row.col }) : null;
  }

  async unclaimed(): Promise<readonly UnclaimedCase[]> {
    const rows: { id: string; state_since: Date }[] = await this.dataSource.query(UNCLAIMED);
    return rows.map((row) => ({ conversationId: row.id, waitingSince: row.state_since }));
  }
}

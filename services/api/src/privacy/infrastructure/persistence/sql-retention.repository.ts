import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { RetentionRun } from '../../domain/retention-report.js';
import type {
  ConversationCounts,
  PurgeCounts,
  RetentionRepository,
} from '../../domain/retention.repository.port.js';
import type { RetentionCutoffs } from '../../domain/value-objects/retention-cutoffs.vo.js';
import { NS_ORDER_CUSTOMER } from '../../../shared/infrastructure/database/advisory-locks.js';
import {
  CHAT_HELD,
  CHAT_QUIET,
  CLOSED_UNPAID,
  CUSTOMER_FREE,
  CUSTOMER_FREE_AFTER_PURGE,
  DELETABLE,
  HAS_CASE,
  IDLE_ACCOUNT,
  LIVE_STOCK,
  NO_CASE,
  PHONE_FREE,
  PHONE_FREE_AFTER_PURGE,
} from './retention-conditions.js';

// Filas por lote y por transacción: acota cuánto esperan los pedidos nuevos de esas clientas (D3).
export const RETENTION_BATCH = 50;

const COUNT_ORDERS = `SELECT count(*)::int AS n FROM orders o WHERE ${DELETABLE('o')}`;
const COUNT_CUSTOMERS = `SELECT count(*)::int AS n FROM customers c WHERE c.seen_at < $1 AND ${CUSTOMER_FREE_AFTER_PURGE}`;
const COUNT_HELD_BY_CASE = `SELECT count(*)::int AS n FROM orders o WHERE ${CLOSED_UNPAID('o')} AND ${HAS_CASE('o')}`;
const COUNT_HELD_BY_STOCK = `SELECT count(*)::int AS n FROM orders o WHERE ${CLOSED_UNPAID('o')} AND ${NO_CASE('o')} AND ${LIVE_STOCK('o')}`;
const COUNT_IDLE = `SELECT count(*)::int AS n FROM customer_accounts a WHERE ${IDLE_ACCOUNT}`;
const IDLE_IDS = `SELECT a.id FROM customer_accounts a WHERE ${IDLE_ACCOUNT} ORDER BY a.last_sign_in_at, a.id LIMIT $2`;
const COUNT_CHATS = `
  SELECT (count(*) FILTER (WHERE NOT (${CHAT_HELD})))::int AS conversations,
         (count(*) FILTER (WHERE ${CHAT_HELD}))::int AS held
  FROM conversations cv WHERE ${CHAT_QUIET} AND ${PHONE_FREE_AFTER_PURGE}`;

const PICK_ORDERS = `
  SELECT o.id, o.customer_id FROM orders o WHERE ${DELETABLE('o')}
  ORDER BY o.status_since, o.id LIMIT $2 FOR UPDATE OF o SKIP LOCKED`;
// La condición otra vez, sobre las filas ya bloqueadas: lo que cambió desde la selección sale.
const RECHECK_ORDERS = `SELECT o.id FROM orders o WHERE o.id = ANY($2::uuid[]) AND ${DELETABLE('o')}`;
const DELETE_LINES = 'DELETE FROM order_lines WHERE order_id = ANY($1::uuid[])';
const DELETE_ORDERS = 'DELETE FROM orders WHERE id = ANY($1::uuid[])';
const LOCK_CUSTOMER = 'SELECT pg_advisory_xact_lock($1, hashtext($2))';
const DELETE_CUSTOMER = `
  WITH gone AS (
    DELETE FROM customers c WHERE c.id = $1 AND c.seen_at < $2 AND ${CUSTOMER_FREE} RETURNING c.id
  ) SELECT count(*)::int AS n FROM gone`;
const PICK_CUSTOMERS = `
  SELECT c.id FROM customers c
  WHERE c.seen_at < $1 AND ${CUSTOMER_FREE} AND c.id > $2 ORDER BY c.id LIMIT $3`;

const CHAT_PURGEABLE = `${CHAT_QUIET} AND NOT (${CHAT_HELD}) AND ${PHONE_FREE}`;
const PICK_CHATS = `
  SELECT cv.id FROM conversations cv WHERE ${CHAT_PURGEABLE}
  ORDER BY cv.updated_at, cv.id LIMIT $2 FOR UPDATE OF cv SKIP LOCKED`;
const RECHECK_CHATS = `SELECT cv.id FROM conversations cv WHERE cv.id = ANY($2::uuid[]) AND ${CHAT_PURGEABLE}`;
// Los mensajes primero: así no dependen del orden en que caen los adjuntos y los mensajes en cascada.
const DELETE_MESSAGES = 'DELETE FROM conversation_messages WHERE conversation_id = ANY($1::uuid[])';
const DELETE_CHATS = 'DELETE FROM conversations WHERE id = ANY($1::uuid[])';
const DELETE_DELIVERIES = 'DELETE FROM simulator_deliveries WHERE created_at < $1';

// Llamadas al modelo con cuerpo guardado, anteriores al corte del agente (sales-agent D14).
const WITH_BODY = `created_at < $1 AND (request IS NOT NULL OR response IS NOT NULL)`;
const COUNT_AGENT_LOGS = `SELECT count(*)::int AS n FROM agent_model_calls WHERE ${WITH_BODY}`;
const PICK_AGENT_LOGS = `SELECT id FROM agent_model_calls WHERE ${WITH_BODY} ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED`;
// Solo el cuerpo y la respuesta: tokens, costo, tiempo y error quedan, porque el tope del mes se calcula con ellos.
const CLEAR_AGENT_LOGS = `UPDATE agent_model_calls SET request = NULL, response = NULL WHERE id = ANY($1::uuid[])`;

const INSERT_RUN = `
  INSERT INTO retention_runs (id, started_at, finished_at, mode, "trigger", never_paid_days,
    idle_account_days, orders_deleted, customers_deleted, accounts_deleted, orders_held_by_case,
    orders_held_by_stock, conversations_deleted, conversations_held_by_case, agent_logs_cleared)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`;

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const NONE: PurgeCounts = { ordersDeleted: 0, customersDeleted: 0 };

// Borrado por plazo sobre las tablas de pedidos, clientas, cuentas y chats, con SQL como `SqlOrderDeskReader`
// (D10). Toda consulta lleva parámetros; los candados y los lotes son los de D3.
@Injectable()
export class SqlRetentionRepository implements RetentionRepository {
  constructor(private readonly dataSource: DataSource) {}

  async count(cutoffs: RetentionCutoffs): Promise<PurgeCounts> {
    return {
      ordersDeleted: await this.number(COUNT_ORDERS, [cutoffs.orders]),
      customersDeleted: await this.number(COUNT_CUSTOMERS, [cutoffs.orders]),
    };
  }

  countHeldByCase(cutoffs: RetentionCutoffs): Promise<number> {
    return this.number(COUNT_HELD_BY_CASE, [cutoffs.orders]);
  }

  countHeldByStock(cutoffs: RetentionCutoffs): Promise<number> {
    return this.number(COUNT_HELD_BY_STOCK, [cutoffs.orders]);
  }

  countIdleAccounts(cutoffs: RetentionCutoffs): Promise<number> {
    return this.number(COUNT_IDLE, [cutoffs.accounts]);
  }

  async countConversations(cutoffs: RetentionCutoffs): Promise<ConversationCounts> {
    const rows: { conversations: number; held: number }[] = await this.dataSource.query(
      COUNT_CHATS,
      [cutoffs.orders]
    );
    return { conversations: rows[0].conversations, conversationsHeldByCase: rows[0].held };
  }

  async idleAccounts(cutoffs: RetentionCutoffs, limit: number): Promise<string[]> {
    const rows: { id: string }[] = await this.dataSource.query(IDLE_IDS, [cutoffs.accounts, limit]);
    return rows.map((row) => row.id);
  }

  countAgentLogs(cutoffs: RetentionCutoffs): Promise<number> {
    return this.number(COUNT_AGENT_LOGS, [cutoffs.agentLogs]);
  }

  async clearAgentLogs(cutoffs: RetentionCutoffs): Promise<number> {
    let total = 0;
    for (;;) {
      const cleared = await this.dataSource.transaction((m) =>
        this.clearAgentBatch(m, cutoffs.agentLogs)
      );
      if (cleared === 0) return total;
      total += cleared;
    }
  }

  async purgeOrders(cutoffs: RetentionCutoffs): Promise<PurgeCounts> {
    const total = { ...NONE };
    for (;;) {
      const batch = await this.dataSource.transaction((m) =>
        this.purgeOrderBatch(m, cutoffs.orders)
      );
      if (batch.ordersDeleted === 0) return total;
      total.ordersDeleted += batch.ordersDeleted;
      total.customersDeleted += batch.customersDeleted;
    }
  }

  async purgeCustomers(cutoffs: RetentionCutoffs): Promise<number> {
    let [total, after] = [0, NIL_UUID];
    for (;;) {
      const params = [cutoffs.orders, after, RETENTION_BATCH];
      const rows: { id: string }[] = await this.dataSource.query(PICK_CUSTOMERS, params);
      if (rows.length === 0) return total;
      const ids = rows.map((row) => row.id);
      total += await this.dataSource.transaction((m) =>
        this.deleteCustomers(m, ids, cutoffs.orders)
      );
      after = ids[ids.length - 1] as string;
    }
  }

  async purgeConversations(cutoffs: RetentionCutoffs): Promise<number> {
    let total = 0;
    for (;;) {
      const deleted = await this.dataSource.transaction((m) =>
        this.purgeChatBatch(m, cutoffs.orders)
      );
      if (deleted === 0) break;
      total += deleted;
    }
    await this.dataSource.query(DELETE_DELIVERIES, [cutoffs.orders]);
    return total;
  }

  async record(run: RetentionRun): Promise<void> {
    const params: unknown[] = [randomUUID(), run.startedAt, run.finishedAt, run.mode, run.trigger];
    params.push(run.neverPaidDays, run.idleAccountDays, run.ordersDeleted, run.customersDeleted);
    params.push(run.accountsDeleted, run.ordersHeldByCase, run.ordersHeldByStock);
    params.push(run.conversationsDeleted, run.conversationsHeldByCase, run.agentLogsCleared);
    await this.dataSource.query(INSERT_RUN, params);
  }

  private async number(sql: string, params: unknown[]): Promise<number> {
    const rows: { n: number }[] = await this.dataSource.query(sql, params);
    return rows[0].n;
  }

  // Un lote: bloquea hasta 50 pedidos borrables (SKIP LOCKED), revisa la condición sobre lo bloqueado,
  // borra líneas y pedidos y, de sus clientas, las que se quedan sin pedidos.
  private async purgeOrderBatch(manager: EntityManager, cut: Date): Promise<PurgeCounts> {
    const picked: { id: string; customer_id: string }[] = await manager.query(PICK_ORDERS, [
      cut,
      RETENTION_BATCH,
    ]);
    if (picked.length === 0) return { ...NONE };
    const still: { id: string }[] = await manager.query(RECHECK_ORDERS, [
      cut,
      picked.map((r) => r.id),
    ]);
    const ids = still.map((row) => row.id);
    if (ids.length === 0) return { ...NONE };
    await manager.query(DELETE_LINES, [ids]);
    await manager.query(DELETE_ORDERS, [ids]);
    const customers = picked.filter((row) => ids.includes(row.id)).map((row) => row.customer_id);
    return {
      ordersDeleted: ids.length,
      customersDeleted: await this.deleteCustomers(manager, customers, cut),
    };
  }

  // Una clienta por vez y en orden de id, con el candado que toma `create` (D3). Devuelve cuántas borró.
  private async deleteCustomers(manager: EntityManager, ids: string[], cut: Date): Promise<number> {
    let deleted = 0;
    for (const id of [...new Set(ids)].sort()) {
      await manager.query(LOCK_CUSTOMER, [NS_ORDER_CUSTOMER, id]);
      const rows: { n: number }[] = await manager.query(DELETE_CUSTOMER, [id, cut]);
      deleted += rows[0].n;
    }
    return deleted;
  }

  private async clearAgentBatch(manager: EntityManager, cut: Date): Promise<number> {
    const picked: { id: string }[] = await manager.query(PICK_AGENT_LOGS, [cut, RETENTION_BATCH]);
    if (picked.length === 0) return 0;
    await manager.query(CLEAR_AGENT_LOGS, [picked.map((row) => row.id)]);
    return picked.length;
  }

  private async purgeChatBatch(manager: EntityManager, cut: Date): Promise<number> {
    const picked: { id: string }[] = await manager.query(PICK_CHATS, [cut, RETENTION_BATCH]);
    if (picked.length === 0) return 0;
    const still: { id: string }[] = await manager.query(RECHECK_CHATS, [
      cut,
      picked.map((r) => r.id),
    ]);
    const ids = still.map((row) => row.id);
    if (ids.length === 0) return 0;
    await manager.query(DELETE_MESSAGES, [ids]);
    await manager.query(DELETE_CHATS, [ids]);
    return ids.length;
  }
}

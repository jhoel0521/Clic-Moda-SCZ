import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { RetentionRun } from '../../src/privacy/domain/retention-report.js';
import type { RetentionRepository } from '../../src/privacy/domain/retention.repository.port.js';
import type {
  RetentionHarness,
  SeedAccount,
  SeedConversation,
  SeedOrder,
} from '../../src/privacy/testing/retention-contract-types.js';
import {
  insertDeliveryLog,
  insertOrderVariant,
  insertRefund,
  testLinkCode,
} from '../orders/orders-sql.js';
import { truncateAll } from '../support/db.js';

let phoneSequence = 0;
const newPhone = (): string => `+5917${String(900_0000 + ++phoneSequence).padStart(7, '0')}`;

const INSERT_ORDER = `
  INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since,
    payment_claimed_at, paid_at, attention_reason, idempotency_key, request_hash, created_at,
    updated_at, account_id, delivery_address, link_code)
  VALUES ($1, $2, 'WEB', $3, $4, 1, $5, $6, $7, $8, $9, repeat('a', 64), $5, $5, $10, $11, $12)`;

const INSERT_LINE = `
  INSERT INTO order_lines (order_id, line_no, variant_id, units, price_cents, sku, reservation_id,
    reservation_status)
  VALUES ($1, 1, $2, 1, 10000, 'SKU-RETENCION', $3, $4)`;

const INSERT_RESERVATION = `
  INSERT INTO stock_reservations (id, variant_id, holder_ref, line_no, units, status, expires_at, frozen_until)
  VALUES ($1, $2, $3, 1, 1, $4, $5, $5)`;

// Un comando RESERVE pendiente: es el único tipo que lleva `holder_ref` (CK_stock_commands_holder).
const INSERT_COMMAND = `
  INSERT INTO stock_commands (id, variant_id, type, quantity, reason, operator, request_hash, status,
    reservation_id, holder_ref, line_no)
  VALUES ($1, $2, 'RESERVE', 1, 'Reserva', 'system:orders', repeat('a', 64), 'PENDING', $3, $4, 1)`;

const INSERT_CHAT = `
  INSERT INTO conversations (id, channel, contact_phone, state, state_since, created_at, updated_at)
  VALUES ($1, 'SIMULATOR', $2, $3, $4, $4, $4)`;

const INSERT_MESSAGE = `
  INSERT INTO conversation_messages (id, conversation_id, channel, direction, author, body,
    attachment_id, external_id, status, created_at)
  VALUES ($1, $2, 'SIMULATOR', 'IN', 'CUSTOMER', 'hola', $3, $4, $5, $6)`;

const INSERT_ATTACHMENT = `
  INSERT INTO chat_attachments (id, conversation_id, content_type, size_bytes, bytes, created_at)
  VALUES ($1, $2, 'image/png', 4, '\\x89504e47', $3)`;

export function sqlRetentionHarness(db: DataSource, repo: RetentionRepository): RetentionHarness {
  const state: { variantId?: string } = {};
  const variant = async (): Promise<string> => (state.variantId ??= await insertOrderVariant(db));
  const count = async (sql: string, params: unknown[]): Promise<number> =>
    (await db.query(`SELECT count(*)::int AS n ${sql}`, params))[0].n;
  return {
    repo,
    seed: {
      customer: (spec) => insertCustomer(db, spec),
      order: async (spec) => insertOrder(db, spec, await variant()),
      account: (spec) => insertAccount(db, spec, variant),
      conversation: (spec) => insertConversation(db, spec),
      simulatorDelivery: ({ createdAt }) => insertDelivery(db, createdAt),
      agentCall: (spec) => insertAgentCall(db, spec),
    },
    read: readersOf(count, db),
  };
}

// Vacía todas las tablas antes de cada caso (el contrato exige un repositorio vacío).
export async function emptyDatabase(db: DataSource): Promise<void> {
  await truncateAll(db);
}

async function insertCustomer(
  db: DataSource,
  spec: { seenAt: Date; phone?: string }
): Promise<string> {
  const id = randomUUID();
  await db.query(
    'INSERT INTO customers (id, phone, created_at, updated_at, seen_at) VALUES ($1, $2, $3, $3, $3)',
    [id, spec.phone ?? newPhone(), spec.seenAt]
  );
  return id;
}

async function insertOrder(db: DataSource, spec: SeedOrder, variantId: string): Promise<string> {
  const [id, customerId] = [
    randomUUID(),
    spec.customer ?? (await insertCustomer(db, { seenAt: spec.statusSince })),
  ];
  const mode = spec.deliveryAddress ? 'DELIVERY' : 'PICKUP';
  const when = spec.statusSince;
  const params = [id, customerId, spec.status, mode, when, spec.claimed ? when : null];
  params.push(spec.paid ? when : null, spec.attention ?? null, randomUUID());
  params.push(spec.account ?? null, spec.deliveryAddress ?? null, testLinkCode());
  await db.query(INSERT_ORDER, params);
  await insertLine(db, id, variantId, spec.lineReservation ?? 'EXPIRED');
  await insertLog(db, id, spec);
  if (spec.stockReservation) await insertReservation(db, id, variantId, spec);
  if (spec.pendingCommand) {
    await db.query(INSERT_COMMAND, [randomUUID(), variantId, randomUUID(), id]);
  }
  return id;
}

// Las anotaciones del historial de entrega del pedido: cada una, un cambio de modalidad.
async function insertLog(db: DataSource, orderId: string, spec: SeedOrder): Promise<void> {
  for (let index = 0; index < (spec.deliveryLog ?? 0); index++) {
    const at = new Date(spec.statusSince.getTime() + index * 1000);
    const entry = {
      orderId,
      kind: 'DELIVERY_CHANGED' as const,
      detail: 'mode',
      by: randomUUID(),
      at,
    };
    await insertDeliveryLog(db, entry);
  }
}

async function insertLine(db: DataSource, orderId: string, variantId: string, status: string) {
  await db.query(INSERT_LINE, [orderId, variantId, randomUUID(), status]);
}

async function insertReservation(
  db: DataSource,
  orderId: string,
  variantId: string,
  spec: SeedOrder
): Promise<void> {
  const at = new Date(spec.statusSince.getTime() + 3_600_000);
  await db.query(INSERT_RESERVATION, [randomUUID(), variantId, orderId, spec.stockReservation, at]);
}

async function insertAccount(
  db: DataSource,
  spec: SeedAccount,
  variant: () => Promise<string>
): Promise<string> {
  const id = randomUUID();
  await db.query('INSERT INTO customer_accounts (id, email, last_sign_in_at) VALUES ($1, $2, $3)', [
    id,
    `cuenta-${id}@pruebas.example.bo`,
    spec.lastSignInAt,
  ]);
  if (spec.orderStatus) {
    const { orderStatus: status, lastSignInAt: statusSince, attention } = spec;
    const order = { status, statusSince, attention, account: id };
    const orderId = await insertOrder(db, order, await variant());
    if (spec.refund) await deliverWithRefund(db, orderId, spec.refund, statusSince);
  }
  return id;
}

const DELIVERED = `UPDATE orders SET paid_at = $2, delivery_status = 'DELIVERED', prepared_at = $2,
  prepared_by = $3, delivered_at = $2, delivered_by = $3 WHERE id = $1`;

// El pedido queda pagado y entregado, con una devolución `EXTRA` en ese estado (order-refunds D6).
async function deliverWithRefund(
  db: DataSource,
  orderId: string,
  status: 'DUE' | 'DONE',
  at: Date
): Promise<void> {
  await db.query(DELIVERED, [orderId, at, randomUUID()]);
  await insertRefund(db, { orderId, no: 1, status, amountCents: 10000, openedAt: at });
}

async function insertConversation(db: DataSource, spec: SeedConversation): Promise<string> {
  const id = randomUUID();
  const at = spec.lastMessageAt;
  await db.query(INSERT_CHAT, [id, spec.phone ?? newPhone(), spec.state ?? 'AGENT', at]);
  let attachmentId: string | null = null;
  if (spec.attachment) {
    attachmentId = randomUUID();
    await db.query(INSERT_ATTACHMENT, [attachmentId, id, at]);
  }
  const status = spec.pendingInbound ? 'PENDING' : 'DONE';
  await db.query(INSERT_MESSAGE, [randomUUID(), id, attachmentId, randomUUID(), status, at]);
  return id;
}

async function insertDelivery(db: DataSource, createdAt: Date): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO simulator_deliveries (id, provider_message_id, to_phone, body, created_at)
     VALUES ($1, $2, '+59170000000', 'Hola', $3)`,
    [id, `sim-${id}`, createdAt]
  );
  return id;
}

type Count = (sql: string, params: unknown[]) => Promise<number>;

const rowToRun = (row: Record<string, unknown>): RetentionRun =>
  ({
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    mode: row.mode,
    trigger: row.trigger,
    neverPaidDays: row.never_paid_days,
    idleAccountDays: row.idle_account_days,
    ordersDeleted: row.orders_deleted,
    customersDeleted: row.customers_deleted,
    accountsDeleted: row.accounts_deleted,
    ordersHeldByCase: row.orders_held_by_case,
    ordersHeldByStock: row.orders_held_by_stock,
    conversationsDeleted: row.conversations_deleted,
    conversationsHeldByCase: row.conversations_held_by_case,
    agentLogsCleared: row.agent_logs_cleared,
  }) as RetentionRun;

function readersOf(count: Count, db: DataSource): RetentionHarness['read'] {
  const exists =
    (table: string, column = 'id') =>
    async (id: string) =>
      (await count(`FROM ${table} WHERE ${column} = $1`, [id])) > 0;
  return {
    orderExists: exists('orders'),
    linesOf: (id) => count('FROM order_lines WHERE order_id = $1', [id]),
    logOf: (id) => count('FROM order_delivery_log WHERE order_id = $1', [id]),
    stockReservationExists: exists('stock_reservations', 'holder_ref'),
    customerExists: exists('customers'),
    addressExists: exists('orders', 'delivery_address'),
    conversationExists: exists('conversations'),
    messagesOf: (id) => count('FROM conversation_messages WHERE conversation_id = $1', [id]),
    attachmentsOf: (id) => count('FROM chat_attachments WHERE conversation_id = $1', [id]),
    deliveryExists: exists('simulator_deliveries'),
    agentCall: (id) => readAgentCall(db, id),
    runs: async () =>
      (await db.query('SELECT * FROM retention_runs ORDER BY started_at')).map(rowToRun),
  };
}

// Una corrida del agente en un chat nuevo (la siembra va con SQL, no con los repositorios del agente).
export async function insertAgentRun(db: DataSource, conversationId?: string): Promise<string> {
  const chat = conversationId ?? (await insertConversation(db, { lastMessageAt: new Date() }));
  const id = randomUUID();
  await db.query(
    `INSERT INTO agent_runs (id, conversation_id, inbound_message_id, outcome, created_at)
     VALUES ($1, $2, $3, 'REPLY', now())`,
    [id, chat, randomUUID()]
  );
  return id;
}

// Una llamada al modelo con cuerpo y respuesta y el costo dado.
async function insertAgentCall(
  db: DataSource,
  spec: { createdAt: Date; costMicroUsd: number }
): Promise<string> {
  const [id, runId] = [randomUUID(), await insertAgentRun(db)];
  await db.query(
    `INSERT INTO agent_model_calls (id, run_id, request, response, input_tokens, output_tokens,
       cost_micro_usd, latency_ms, created_at)
     VALUES ($1, $2, '{"mensajes":["hola"]}', '{"texto":"respuesta"}', 100, 20, $3, 300, $4)`,
    [id, runId, spec.costMicroUsd, spec.createdAt]
  );
  return id;
}

async function readAgentCall(
  db: DataSource,
  id: string
): Promise<{ hasBody: boolean; costMicroUsd: number } | null> {
  const rows: { body: boolean; cost: string }[] = await db.query(
    `SELECT (request IS NOT NULL OR response IS NOT NULL) AS body, cost_micro_usd AS cost
     FROM agent_model_calls WHERE id = $1`,
    [id]
  );
  return rows[0] ? { hasBody: rows[0].body, costMicroUsd: Number(rows[0].cost) } : null;
}

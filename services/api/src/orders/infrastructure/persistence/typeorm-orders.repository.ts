import { Inject, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  NS_ORDER_CUSTOMER,
  NS_ORDER_IDEMPOTENCY,
} from '../../../shared/infrastructure/database/advisory-locks.js';
import {
  LIVE_CHANGES,
  type LiveChangesPort,
} from '../../../shared/application/live/live-changes.port.js';
import { EventOutbox } from '../../../shared/infrastructure/events/event-outbox.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { OrderRefund } from '../../domain/entities/order-refund.js';
import {
  AccountPairLimitExceededError,
  CartCodeConsumedError,
  CartCodeExpiredError,
  CartCodeNotFoundError,
  OrderIdempotencyConflictError,
  OrderNotFoundError,
  PairLimitExceededError,
  WebHoldLimitReachedError,
} from '../../domain/errors/order.errors.js';
import type { CreateGuard, OrdersRepository } from '../../domain/orders.repository.port.js';
import type { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import type { OrderLinkCode } from '../../domain/value-objects/order-link-code.vo.js';
import {
  LINE_COLUMNS,
  ORDER_COLUMNS,
  SELECT_REFUNDS,
  toOrder,
  type OrderLineRow,
  type OrderRefundRow,
  type OrderRow,
} from './order.rows.js';
import { visibleState } from './visible-state.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INSERT_ORDER = `
  INSERT INTO orders (id, customer_id, source, status, status_since, delivery_mode, ref,
    recipient_name, attempt, payment_claimed_at, payment_claimed_by, paid_at, reject_reason,
    expire_reason, attention_reason, cart_code, created_by, idempotency_key, request_hash,
    created_at, updated_at, account_id, link_code)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19,
    $20, $21, $22, $23)
  RETURNING number`;

const INSERT_LINE = `
  INSERT INTO order_lines (order_id, line_no, variant_id, units, price_cents, sku, reservation_id,
    reservation_status, reject_reason)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;

const SELECT_ORDER = `SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`;
const SELECT_LINES = `SELECT ${LINE_COLUMNS} FROM order_lines WHERE order_id = $1 ORDER BY line_no`;
const LOCK_ORDER = `${SELECT_ORDER} FOR UPDATE`;

// `updated_at` sale del pedido: el repositorio no pone la hora por su cuenta (D6).
const UPDATE_ORDER = `
  UPDATE orders SET status = $2, status_since = $3, attempt = $4, payment_claimed_at = $5,
    payment_claimed_by = $6, paid_at = $7, reject_reason = $8, expire_reason = $9,
    attention_reason = $10, updated_at = $11, delivery_mode = $12, delivery_status = $13,
    prepared_at = $14, prepared_by = $15, delivered_at = $16, delivered_by = $17,
    delivery_address = $18, recipient_name = $19, sent_at = $20, sent_by = $21, pickup_at = $22,
    delivery_city = $23, recipient_phone = $24, tracking = $25, warehouse_note = $26,
    problem_kind = $27, problem_note = $28, problem_at = $29, problem_by = $30, returned_at = $31,
    returned_by = $32, return_reason = $33, return_note = $34, returned_lines = $35
  WHERE id = $1`;

// Una anotación del historial de entrega (D2), en la misma transacción que el cambio.
const INSERT_LOG = `
  INSERT INTO order_delivery_log (order_id, kind, detail, done_by, done_at)
  VALUES ($1, $2, $3, $4, $5)`;

const UPDATE_LINE = `
  UPDATE order_lines SET reservation_id = $3, reservation_status = $4, reject_reason = $5
  WHERE order_id = $1 AND line_no = $2`;

// Cada devolución se escribe entera: la primera vez se inserta y después cambia solo lo que registrar,
// corregir o quitar tocan. Lo de abrir (motivo, monto, nota, persona, hora) no cambia nunca (D3).
const UPSERT_REFUND = `
  INSERT INTO order_refunds (order_id, refund_no, kind, status, amount_cents, note, opened_at,
    opened_by, after_delivery, returned_cents, method, done_note, done_at, done_by, void_note,
    voided_at, voided_by, last_key)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
  ON CONFLICT (order_id, refund_no) DO UPDATE SET status = EXCLUDED.status,
    returned_cents = EXCLUDED.returned_cents, method = EXCLUDED.method,
    done_note = EXCLUDED.done_note, done_at = EXCLUDED.done_at, done_by = EXCLUDED.done_by,
    void_note = EXCLUDED.void_note, voided_at = EXCLUDED.voided_at,
    voided_by = EXCLUDED.voided_by, last_key = EXCLUDED.last_key`;

// Las líneas de una devolución no cambian: se insertan una vez.
const INSERT_REFUND_LINE = `
  INSERT INTO order_refund_lines (order_id, refund_no, line_no, units, restock)
  VALUES ($1, $2, $3, $4, $5)
  ON CONFLICT (order_id, refund_no, line_no) DO NOTHING`;

const FIND_BY_RESERVATION = 'SELECT order_id FROM order_lines WHERE reservation_id = $1';
const FIND_BY_LINK_CODE = 'SELECT id FROM orders WHERE link_code = $1';

// Por la clave primaria, sin índice propio (D12). Los abiertos y, por D8, los cerrados con una línea
// ACTIVE: la reserva de esa línea sigue viva y hay que liberarla.
const FOR_RECONCILIATION = `
  SELECT o.id FROM orders o
  WHERE ($1::uuid IS NULL OR o.id > $1)
    AND (o.status IN ('RESERVING','RESERVED','CONFIRMING')
         OR (o.status IN ('CANCELLED','EXPIRED','REJECTED')
             AND EXISTS (SELECT 1 FROM order_lines l
                         WHERE l.order_id = o.id AND l.reservation_status = 'ACTIVE')))
  ORDER BY o.id LIMIT $2`;

// Pasos de `create` (D8). Los candados son de transacción: se sueltan al confirmar o deshacer.
const LOCK = 'SELECT pg_advisory_xact_lock($1, hashtext($2))';
const SELECT_BY_KEY = `SELECT ${ORDER_COLUMNS} FROM orders WHERE idempotency_key = $1`;
const HELD_UNITS = `
  SELECT COALESCE(SUM(l.units), 0)::int AS units FROM order_lines l JOIN orders o ON o.id = l.order_id
  WHERE o.customer_id = $1 AND o.status IN ('RESERVING','RESERVED','CONFIRMING')`;
const ACCOUNT_HELD_UNITS = `
  SELECT COALESCE(SUM(l.units), 0)::int AS units FROM order_lines l JOIN orders o ON o.id = l.order_id
  WHERE o.account_id = $1 AND o.status IN ('RESERVING','RESERVED','CONFIRMING')`;
const WEB_HELD_UNITS = `
  SELECT COALESCE(SUM(l.units), 0)::int AS units FROM order_lines l JOIN orders o ON o.id = l.order_id
  WHERE o.source = 'WEB' AND o.status IN ('RESERVING','RESERVED')`;
const CONSUME_CODE = `
  UPDATE carts SET consumed_at = $2, order_id = $3
  WHERE code = $1 AND consumed_at IS NULL AND expires_at > $2`;
const READ_CODE = 'SELECT consumed_at FROM carts WHERE code = $1';

type Executor = DataSource | EntityManager;
type Created = { order: Order; replayed: boolean };

const isUuid = (id: string): boolean => UUID_FORMAT.test(id);

// Los valores de `UPDATE_ORDER`, en su orden.
function updateParams(order: Order): unknown[] {
  const p = order.snapshot();
  return [
    ...[p.id, p.status, p.statusSince, p.attempt, p.paymentClaimedAt, p.paymentClaimedBy],
    ...[p.paidAt, p.rejectReason, p.expireReason, p.attentionReason, p.updatedAt],
    ...[p.deliveryMode, p.deliveryStatus, p.preparedAt, p.preparedBy],
    ...[p.deliveredAt, p.deliveredBy, p.deliveryAddress],
    ...[p.recipientName, p.sentAt, p.sentBy, p.pickupAt, p.deliveryCity, p.recipientPhone],
    ...[p.tracking, p.warehouseNote, p.problemKind, p.problemNote, p.problemAt, p.problemBy],
    ...[p.returnedAt, p.returnedBy, p.returnReason, p.returnNote, p.returnedLines],
  ];
}

// Los valores de `UPSERT_REFUND`, en su orden.
function refundParams(orderId: string, r: OrderRefund): unknown[] {
  return [
    ...[orderId, r.no, r.kind, r.status, r.amountCents, r.note, r.openedAt, r.openedBy],
    ...[r.afterDelivery, r.returnedCents, r.method, r.doneNote, r.doneAt, r.doneBy],
    ...[r.voidNote, r.voidedAt, r.voidedBy, r.lastKey],
  ];
}

// Los valores de `INSERT_ORDER`, en su orden.
function orderParams(order: Order, guard: CreateGuard): unknown[] {
  const p = order.snapshot();
  return [
    ...[
      p.id,
      p.customerId,
      p.source,
      p.status,
      p.statusSince,
      p.deliveryMode,
      p.ref?.value ?? null,
    ],
    ...[p.recipientName, p.attempt, p.paymentClaimedAt, p.paymentClaimedBy, p.paidAt],
    ...[p.rejectReason, p.expireReason, p.attentionReason, p.cartCode?.value ?? null, p.createdBy],
    ...[guard.idempotency.key, guard.idempotency.requestHash, p.createdAt, p.updatedAt],
    ...[guard.account?.id ?? null, p.linkCode.value],
  ];
}

// Pedidos en Postgres. Cada escritura publica los eventos del pedido con el mismo `manager` (D6).
@Injectable()
export class TypeOrmOrdersRepository implements OrdersRepository {
  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: EventOutbox,
    @Inject(LIVE_CHANGES) private readonly live: LiveChangesPort
  ) {}

  // Todo en una transacción, en el orden de D8: la clave, el tope, el de la cuenta, el tope global de la web, el código y el guardado. El índice
  // único de la clave es solo una red: si dispara, la transacción se deshace y el error sale tal cual.
  async create(order: Order, guard: CreateGuard, now: Date): Promise<Created> {
    return this.dataSource.transaction(async (manager): Promise<Created> => {
      const { key, requestHash } = guard.idempotency;
      await manager.query(LOCK, [NS_ORDER_IDEMPOTENCY, key]);
      const known = await this.findByKey(manager, key, requestHash);
      if (known) return { order: known, replayed: true };
      if (guard.pairLimit !== null) await this.checkPairLimit(manager, order, guard.pairLimit);
      if (guard.account) await this.checkAccountPairLimit(manager, order, guard.account);
      if (guard.webHoldLimit !== null) await this.checkWebHold(manager, order, guard.webHoldLimit);
      if (guard.cartCode) await this.consumeCode(manager, guard.cartCode, order.id, now);
      await this.insertOrder(manager, order, guard);
      await this.insertLines(manager, order);
      await this.saveRefunds(manager, order);
      await this.publishEvents(manager, order);
      return { order, replayed: false };
    });
  }

  findByIdempotencyKey(key: string, requestHash: string): Promise<Order | null> {
    return this.findByKey(this.dataSource, key, requestHash);
  }

  // Bloquea la fila, aplica `fn`, guarda y publica en una transacción; si `fn` lanza, no queda nada.
  // Avisa a las páginas DESPUÉS de que la transacción terminó, y solo si cambió lo que se ve (D3).
  async modify<T>(
    id: string,
    fn: (order: Order) => T,
    _now: Date
  ): Promise<{ order: Order; result: T }> {
    if (!isUuid(id)) throw new OrderNotFoundError();
    const saved = await this.dataSource.transaction(async (manager) => {
      const order = await this.loadOrder(manager, id, LOCK_ORDER);
      if (!order) throw new OrderNotFoundError();
      const before = visibleState(order);
      const result = fn(order);
      await this.updateOrder(manager, order);
      await this.publishEvents(manager, order);
      await this.insertLog(manager, order);
      return { order, result, changed: visibleState(order) !== before };
    });
    if (saved.changed) this.live.notify(`order:${saved.order.id}`);
    return { order: saved.order, result: saved.result };
  }

  // Un id que no es uuid no se consulta.
  async findById(id: string): Promise<Order | null> {
    if (!isUuid(id)) return null;
    return this.loadOrder(this.dataSource, id, SELECT_ORDER);
  }

  async findIdByReservationId(reservationId: string): Promise<string | null> {
    if (!isUuid(reservationId)) return null;
    const params = [reservationId];
    const rows: { order_id: string }[] = await this.dataSource.query(FIND_BY_RESERVATION, params);
    return rows[0]?.order_id ?? null;
  }

  async findIdByLinkCode(code: OrderLinkCode): Promise<string | null> {
    const rows: { id: string }[] = await this.dataSource.query(FIND_BY_LINK_CODE, [code.value]);
    return rows[0]?.id ?? null;
  }

  async findForReconciliation(afterId: string | null, limit: number): Promise<string[]> {
    const params = [afterId, limit];
    const rows: { id: string }[] = await this.dataSource.query(FOR_RECONCILIATION, params);
    return rows.map((row) => row.id);
  }

  // Paso 1: sin fila, null; con la misma huella, el pedido; con otra, el conflicto.
  private async findByKey(executor: Executor, key: string, hash: string): Promise<Order | null> {
    const rows: OrderRow[] = await executor.query(SELECT_BY_KEY, [key]);
    if (!rows.length) return null;
    if (rows[0].request_hash !== hash) throw new OrderIdempotencyConflictError();
    return this.assemble(executor, rows[0]);
  }

  // Paso 2: con el candado de la clienta, sus pares en pedidos abiertos más los del pedido nuevo.
  private async checkPairLimit(manager: EntityManager, order: Order, limit: number) {
    await manager.query(LOCK, [NS_ORDER_CUSTOMER, order.customerId]);
    const rows: { units: number }[] = await manager.query(HELD_UNITS, [order.customerId]);
    const wanted = order.lines.reduce((total, line) => total + line.units, 0);
    if (rows[0].units + wanted > limit) throw new PairLimitExceededError();
  }

  // Tope de la cuenta (D11): con el candado de la cuenta, sus pares en pedidos abiertos más los del nuevo.
  // Usa el espacio de claves de la clienta: un id de cuenta nunca es el de una clienta. Siempre se toma
  // después del candado de la clienta, así dos creaciones no se esperan en círculo.
  private async checkAccountPairLimit(
    manager: EntityManager,
    order: Order,
    account: { id: string; pairLimit: number }
  ) {
    await manager.query(LOCK, [NS_ORDER_CUSTOMER, account.id]);
    const rows: { units: number }[] = await manager.query(ACCOUNT_HELD_UNITS, [account.id]);
    const wanted = order.lines.reduce((total, line) => total + line.units, 0);
    if (rows[0].units + wanted > account.pairLimit) throw new AccountPairLimitExceededError();
  }

  // Tope global de la web (D4): sin candado, es un tope blando. Cuenta los pares de pedidos WEB en
  // RESERVING o RESERVED más los del pedido nuevo.
  private async checkWebHold(manager: EntityManager, order: Order, limit: number) {
    const rows: { units: number }[] = await manager.query(WEB_HELD_UNITS);
    const wanted = order.lines.reduce((total, line) => total + line.units, 0);
    if (rows[0].units + wanted > limit) throw new WebHoldLimitReachedError();
  }

  // Paso 3: consume el código solo si sigue vigente; si no, lee por qué y lanza su error.
  private async consumeCode(manager: EntityManager, code: CartCode, orderId: string, now: Date) {
    const params = [code.value, now, orderId];
    // Con Postgres, `query` de un `UPDATE` devuelve `[filas, cantidad]`.
    const [, count]: [unknown, number] = await manager.query(CONSUME_CODE, params);
    if (count > 0) return;
    const rows: { consumed_at: Date | null }[] = await manager.query(READ_CODE, [code.value]);
    if (!rows.length) throw new CartCodeNotFoundError();
    if (rows[0].consumed_at) throw new CartCodeConsumedError();
    throw new CartCodeExpiredError();
  }

  // Inserta la fila del pedido y le asigna el número que dio la base.
  private async insertOrder(manager: EntityManager, order: Order, guard: CreateGuard) {
    const rows: { number: string }[] = await manager.query(INSERT_ORDER, orderParams(order, guard));
    order.assignNumber(Number(rows[0].number));
  }

  private async insertLines(manager: EntityManager, order: Order): Promise<void> {
    for (const line of order.lines) {
      const { lineNo, variantId, units, priceCents, sku, reservationId } = line;
      await manager.query(INSERT_LINE, [
        ...[order.id, lineNo, variantId, units, priceCents, sku, reservationId],
        ...[line.status, line.rejectReason],
      ]);
    }
  }

  // La fila del pedido y, una por una, las de sus líneas y sus devoluciones.
  private async updateOrder(manager: EntityManager, order: Order): Promise<void> {
    await manager.query(UPDATE_ORDER, updateParams(order));
    for (const line of order.lines) {
      const { lineNo, reservationId, status, rejectReason } = line;
      await manager.query(UPDATE_LINE, [order.id, lineNo, reservationId, status, rejectReason]);
    }
    await this.saveRefunds(manager, order);
  }

  // Cada devolución y después sus líneas, que tienen clave foránea hacia ella (D3).
  private async saveRefunds(manager: EntityManager, order: Order): Promise<void> {
    for (const refund of order.refunds) {
      await manager.query(UPSERT_REFUND, refundParams(order.id, refund));
      for (const { lineNo, units, restock } of refund.lines) {
        await manager.query(INSERT_REFUND_LINE, [order.id, refund.no, lineNo, units, restock]);
      }
    }
  }

  // Las anotaciones del historial de entrega acumuladas, en el orden en que se hicieron: su `id` de
  // identidad conserva ese orden. Van en la misma transacción que el cambio, así un paso nunca queda
  // sin su historial ni al revés.
  private async insertLog(manager: EntityManager, order: Order): Promise<void> {
    for (const entry of order.pullLog()) {
      const { kind, detail, by, at } = entry;
      await manager.query(INSERT_LOG, [order.id, kind, detail, by, at]);
    }
  }

  // Los eventos acumulados, en la misma transacción que el cambio.
  private async publishEvents(manager: EntityManager, order: Order): Promise<void> {
    for (const event of order.pullEvents()) {
      const { type, aggregateId, occurredAt } = event;
      const payload = { ...event.toPayload() };
      await this.outbox.publish(manager, { type, aggregateId, occurredAt, payload });
    }
  }

  // El pedido con sus líneas por `line_no`; null si no existe.
  private async loadOrder(executor: Executor, id: string, select: string): Promise<Order | null> {
    const rows: OrderRow[] = await executor.query(select, [id]);
    if (!rows.length) return null;
    return this.assemble(executor, rows[0]);
  }

  // Las líneas y las devoluciones se leen en consultas aparte, DESPUÉS de la del pedido: con
  // `FOR UPDATE`, así se leen las que dejó quien tenía el bloqueo, no las de antes (D3).
  private async assemble(executor: Executor, row: OrderRow): Promise<Order> {
    const lines: OrderLineRow[] = await executor.query(SELECT_LINES, [row.id]);
    const refunds: OrderRefundRow[] = await executor.query(SELECT_REFUNDS, [row.id]);
    return toOrder(row, lines, refunds);
  }
}

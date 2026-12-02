import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { EventOutbox } from '../../../shared/infrastructure/events/event-outbox.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { CreateGuard, OrdersRepository } from '../../domain/orders.repository.port.js';
import {
  LINE_COLUMNS,
  ORDER_COLUMNS,
  toOrder,
  type OrderLineRow,
  type OrderRow,
} from './order.rows.js';

const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INSERT_ORDER = `
  INSERT INTO orders (id, customer_id, source, status, status_since, delivery_mode, ref,
    recipient_name, attempt, payment_claimed_at, payment_claimed_by, paid_at, reject_reason,
    expire_reason, attention_reason, cart_code, created_by, idempotency_key, request_hash,
    created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19,
    $20, $21)
  RETURNING number`;

const INSERT_LINE = `
  INSERT INTO order_lines (order_id, line_no, variant_id, units, price_cents, sku, reservation_id,
    reservation_status, reject_reason)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;

const SELECT_ORDER = `SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`;
const SELECT_LINES = `SELECT ${LINE_COLUMNS} FROM order_lines WHERE order_id = $1 ORDER BY line_no`;

type Executor = DataSource | EntityManager;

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
  ];
}

// Pedidos en Postgres. Cada escritura publica los eventos del pedido con el mismo `manager` (D6).
@Injectable()
export class TypeOrmOrdersRepository implements OrdersRepository {
  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: EventOutbox
  ) {}

  async create(
    order: Order,
    guard: CreateGuard,
    _now: Date
  ): Promise<{ order: Order; replayed: boolean }> {
    if (guard.pairLimit !== null || guard.cartCode !== null) throw new Error('tarea 11.4');
    await this.dataSource.transaction(async (manager) => {
      await this.insertOrder(manager, order, guard);
      await this.insertLines(manager, order);
      await this.publishEvents(manager, order);
    });
    return { order, replayed: false };
  }

  findByIdempotencyKey(_key: string, _requestHash: string): Promise<Order | null> {
    throw new Error('no implementado');
  }

  modify<T>(
    _id: string,
    _fn: (order: Order) => T,
    _now: Date
  ): Promise<{ order: Order; result: T }> {
    throw new Error('no implementado');
  }

  // Un id que no es uuid no se consulta.
  async findById(id: string): Promise<Order | null> {
    if (!UUID_FORMAT.test(id)) return null;
    return this.loadOrder(this.dataSource, id);
  }

  findIdByReservationId(_reservationId: string): Promise<string | null> {
    throw new Error('no implementado');
  }

  findForReconciliation(_afterId: string | null, _limit: number): Promise<string[]> {
    throw new Error('no implementado');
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

  // Los eventos acumulados, en la misma transacción que el cambio.
  private async publishEvents(manager: EntityManager, order: Order): Promise<void> {
    for (const event of order.pullEvents()) {
      const { type, aggregateId, occurredAt } = event;
      const payload = { ...event.toPayload() };
      await this.outbox.publish(manager, { type, aggregateId, occurredAt, payload });
    }
  }

  // El pedido con sus líneas por `line_no`; null si no existe.
  private async loadOrder(executor: Executor, id: string): Promise<Order | null> {
    const rows: OrderRow[] = await executor.query(SELECT_ORDER, [id]);
    if (!rows.length) return null;
    const lines: OrderLineRow[] = await executor.query(SELECT_LINES, [id]);
    return toOrder(rows[0], lines);
  }
}

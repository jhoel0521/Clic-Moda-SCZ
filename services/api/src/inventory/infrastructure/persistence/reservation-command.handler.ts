import { Inject, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  type ProcessedCommand,
  RESERVATION_SETTINGS,
  type ReservationDecider,
  type ReservationSettings,
} from '../../application/ports/inventory.ports.js';
import type { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import type { StockReservation } from '../../domain/entities/stock-reservation.entity.js';
import {
  ReservationActivated,
  ReservationExpired,
  ReservationRejected,
  ReservationReleased,
  ReservationSaleRejected,
  ReservationSold,
  type ReservationEvent,
  type ReservationEventInput,
  type ReservationEventType,
} from '../../domain/events/reservation-events.js';
import type { ReservationDecision, ReservationState } from '../../domain/reservation-policy.js';
import { StockMovement } from '../../domain/entities/stock-movement.entity.js';
import type { RejectReason } from '../../domain/value-objects/command-values.js';
import { MovementId } from '../../domain/value-objects/ids.vo.js';
import { TypeCode } from '../../domain/value-objects/type-values.vo.js';
import { EventOutbox } from '../../../shared/infrastructure/events/event-outbox.js';
import { advanceExpiryGeneration } from './expiry-generation.js';
import { recordStockApplied, writeMovement } from './stock-writes.js';
import {
  type LevelRow,
  type ReservationRow,
  rowsOf,
  toLevel,
  toReservation,
} from './inventory.rows.js';

type Stock = { onHand: number; reserved: number };
type Decided = { state: ReservationState; decision: ReservationDecision };

const PRE_CLOSE = `
  INSERT INTO stock_reservations
    (id, variant_id, holder_ref, line_no, units, status, created_at, updated_at, resolved_at)
  VALUES ($1, $2, NULL, NULL, 0, 'RELEASED', $3, $3, $3)
  ON CONFLICT (id) DO NOTHING
  RETURNING id`;

type EventFactory = (
  input: ReservationEventInput,
  availableAfter: number,
  occurredAt: Date,
  reason: RejectReason | null
) => ReservationEvent;

const EVENTS: Record<ReservationEventType, EventFactory> = {
  'reservation.activated': (...args) => ReservationActivated.of(...args),
  'reservation.rejected': (...args) => ReservationRejected.of(...args),
  'reservation.released': (...args) => ReservationReleased.of(...args),
  'reservation.expired': (...args) => ReservationExpired.of(...args),
  'reservation.sold': (...args) => ReservationSold.of(...args),
  'reservation.sale_rejected': (...args) => ReservationSaleRejected.of(...args),
};

const LINE_HELD = `
  SELECT 1 FROM stock_reservations
  WHERE holder_ref = $1 AND line_no = $2 AND status IN ('ACTIVE','FROZEN','SOLD') AND id <> $3 LIMIT 1`;

const INSERT_RESERVATION = `
  INSERT INTO stock_reservations
    (id, variant_id, holder_ref, line_no, units, status, reject_reason, expires_at, created_at, updated_at, resolved_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`;

// El movimiento de una venta: clase WITHDRAW y tipo SALE, aunque SALE esté desactivado (D2).
const saleMovement = (
  command: ReservationCommand,
  units: number,
  balanceAfter: number,
  now: Date
): StockMovement =>
  StockMovement.restore({
    id: MovementId.generate(),
    variantId: command.variantId,
    commandId: command.id,
    type: 'WITHDRAW',
    typeCode: TypeCode.of('SALE'),
    delta: -units,
    balanceAfter,
    reason: command.reason,
    operator: command.operator,
    occurredAt: now,
  });

// Procesa los comandos de reserva dentro de la transacción del adaptador (D2 «Un carril, dos
// decisiones»): lee el estado bloqueado, decide con `ReservationPolicy` y aplica con sentencias
// condicionales, de modo que el disponible nunca queda negativo.
@Injectable()
export class ReservationCommandHandler {
  constructor(
    private readonly outbox: EventOutbox,
    @Inject(RESERVATION_SETTINGS) private readonly settings: ReservationSettings
  ) {}

  async handle(
    manager: EntityManager,
    command: ReservationCommand,
    decide: ReservationDecider,
    now: Date
  ): Promise<ProcessedCommand> {
    const state = await this.loadState(manager, command);
    const decision = decide(command, state, now, this.settings);
    switch (command.type) {
      case 'RESERVE':
        return this.reserve(manager, command, { state, decision }, now);
      case 'RELEASE':
        return this.release(manager, command, { state, decision, decide }, now);
      case 'EXPIRE':
        return this.expire(manager, command, { state, decision }, now);
      case 'SELL':
        return this.sell(manager, command, { state, decision }, now);
    }
  }

  // Nivel y reserva bloqueados; el nivel se crea en 0 si la variante no tiene fila.
  private async loadState(
    manager: EntityManager,
    command: ReservationCommand
  ): Promise<ReservationState> {
    const variantId = command.variantId.value;
    await manager.query(
      'INSERT INTO stock_levels (variant_id) VALUES ($1) ON CONFLICT DO NOTHING',
      [variantId]
    );
    const levels: LevelRow[] = await manager.query(
      'SELECT * FROM stock_levels WHERE variant_id = $1 FOR UPDATE',
      [variantId]
    );
    const rows: ReservationRow[] = await manager.query(
      'SELECT * FROM stock_reservations WHERE id = $1 FOR UPDATE',
      [command.reservationId.value]
    );
    const reservation = rows[0] ? toReservation(rows[0]) : null;
    const lineHeld = command.type === 'RESERVE' && (await this.lineHeld(manager, command));
    return { reservation, lineHeld, level: toLevel(levels[0] as LevelRow) };
  }

  private async lineHeld(manager: EntityManager, command: ReservationCommand): Promise<boolean> {
    const rows: unknown[] = await manager.query(LINE_HELD, [
      command.holderRef?.value,
      command.lineNo,
      command.reservationId.value,
    ]);
    return rows.length > 0;
  }

  private async reserve(
    manager: EntityManager,
    command: ReservationCommand,
    { state, decision }: { state: ReservationState; decision: ReservationDecision },
    now: Date
  ): Promise<ProcessedCommand> {
    const read = { onHand: state.level.onHand, reserved: state.level.reserved };
    const stock =
      decision.reservedDelta > 0
        ? await this.holdUnits(manager, command, decision.reservedDelta, now)
        : read;
    if (decision.write === 'INSERT')
      await this.insertReservation(manager, decision.reservation as StockReservation);
    await this.resolveCommand(manager, command, decision, now);
    if (decision.fact) {
      const holder = { holderRef: command.holderRef!.value, lineNo: command.lineNo! };
      await this.publish(manager, decision, holder, stock.onHand - stock.reserved, now);
    }
    return this.processed(command, decision);
  }

  // Sin fila, cierre previo (D2): la fila RELEASED de 0 unidades se inserta solo si no existe.
  private async release(
    manager: EntityManager,
    command: ReservationCommand,
    { state, decision, decide }: Decided & { decide: ReservationDecider },
    now: Date
  ): Promise<ProcessedCommand> {
    if (state.reservation) return this.closeRow(manager, command, { state, decision }, now);
    const inserted: unknown[] = await manager.query(PRE_CLOSE, [
      command.reservationId.value,
      command.variantId.value,
      now,
    ]);
    if (inserted.length > 0) {
      await this.resolveCommand(manager, command, decision, now);
      return this.processed(command, decision);
    }
    const rows: ReservationRow[] = await manager.query(
      'SELECT * FROM stock_reservations WHERE id = $1 FOR UPDATE',
      [command.reservationId.value]
    );
    const current = { ...state, reservation: toReservation(rows[0] as ReservationRow) };
    const redecided = decide(command, current, now, this.settings);
    return this.closeRow(manager, command, { state: current, decision: redecided }, now);
  }

  // Vencida: EXPIRED y devuelve sus unidades. Aún no vence (NOT_DUE): la reserva no cambia de estado
  // y, si el vencimiento de la clave es el vigente, avanza la generación en la misma transacción (D4).
  private async expire(
    manager: EntityManager,
    command: ReservationCommand,
    decided: Decided,
    now: Date
  ): Promise<ProcessedCommand> {
    if (decided.decision.rejectReason === 'NOT_DUE')
      await advanceExpiryGeneration(manager, command.idempotencyKey.value, now);
    return this.closeRow(manager, command, decided, now);
  }

  // Vender (D2): baja físicas y reservadas a la vez, escribe el movimiento WITHDRAW/SALE con su saldo y
  // publica `stock.applied` y `reservation.sold`. Sin aplicar, la fila decide (y el aviso, si lo hay).
  private async sell(
    manager: EntityManager,
    command: ReservationCommand,
    decided: Decided,
    now: Date
  ): Promise<ProcessedCommand> {
    const { decision } = decided;
    if (decision.outcome !== 'APPLIED') return this.closeRow(manager, command, decided, now);
    const row = decision.reservation as StockReservation;
    const stock = await this.sellUnits(manager, command, row.units, now);
    const movement = saleMovement(command, row.units, stock.onHand, now);
    await writeMovement(manager, movement);
    await recordStockApplied(manager, this.outbox, movement, stock.reserved);
    await this.closeReservation(manager, row);
    await manager.query('UPDATE stock_commands SET movement_id = $2 WHERE id = $1', [
      command.id.value,
      movement.id.value,
    ]);
    await this.resolveCommand(manager, command, decision, now, movement.id);
    const holder = { holderRef: row.holderRef!.value, lineNo: row.lineNo! };
    await this.publish(manager, decision, holder, stock.onHand - stock.reserved, now);
    return this.processed(command, decision);
  }

  // No reutiliza `changeStock`, cuya condición falla con el último par reservado (D2).
  private async sellUnits(
    manager: EntityManager,
    command: ReservationCommand,
    units: number,
    now: Date
  ): Promise<Stock> {
    const updated = rowsOf<{ on_hand: number; reserved: number }>(
      await manager.query(
        `UPDATE stock_levels SET on_hand = on_hand - $2, reserved = reserved - $2, updated_at = $3
         WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved`,
        [command.variantId.value, units, now]
      )
    );
    const row = updated[0];
    if (!row) throw new Error('Las reservadas no alcanzan para vender la reserva');
    return { onHand: row.on_hand, reserved: row.reserved };
  }

  // Un comando sobre una fila existente: si se aplica, devuelve sus unidades y la cierra.
  private async closeRow(
    manager: EntityManager,
    command: ReservationCommand,
    { state, decision }: Decided,
    now: Date
  ): Promise<ProcessedCommand> {
    const row = decision.reservation as StockReservation;
    const stock =
      decision.outcome === 'APPLIED'
        ? await this.returnUnits(manager, command, -decision.reservedDelta, now)
        : { onHand: state.level.onHand, reserved: state.level.reserved };
    if (decision.write === 'UPDATE') await this.closeReservation(manager, row);
    await this.resolveCommand(manager, command, decision, now);
    if (decision.fact) {
      const holder = { holderRef: row.holderRef!.value, lineNo: row.lineNo! };
      await this.publish(manager, decision, holder, stock.onHand - stock.reserved, now);
    }
    return this.processed(command, decision);
  }

  // Devuelve las unidades de la fila; sin fila afectada (reservadas incoherentes), es un error (D2).
  private async returnUnits(
    manager: EntityManager,
    command: ReservationCommand,
    units: number,
    now: Date
  ): Promise<Stock> {
    const updated = rowsOf<{ on_hand: number; reserved: number }>(
      await manager.query(
        `UPDATE stock_levels SET reserved = reserved - $2, updated_at = $3
         WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved`,
        [command.variantId.value, units, now]
      )
    );
    const row = updated[0];
    if (!row) throw new Error('Las reservadas no alcanzan para devolver la reserva');
    return { onHand: row.on_hand, reserved: row.reserved };
  }

  private async closeReservation(manager: EntityManager, row: StockReservation): Promise<void> {
    await manager.query(
      'UPDATE stock_reservations SET status = $2, resolved_at = $3, updated_at = $4 WHERE id = $1',
      [row.id.value, row.status, row.resolvedAt, row.updatedAt]
    );
  }

  // Aparta solo si alcanza el disponible; sin fila afectada, es un error (D2).
  private async holdUnits(
    manager: EntityManager,
    command: ReservationCommand,
    units: number,
    now: Date
  ): Promise<Stock> {
    const updated = rowsOf<{ on_hand: number; reserved: number }>(
      await manager.query(
        `UPDATE stock_levels SET reserved = reserved + $2, updated_at = $3
         WHERE variant_id = $1 AND on_hand - reserved >= $2 RETURNING on_hand, reserved`,
        [command.variantId.value, units, now]
      )
    );
    const row = updated[0];
    if (!row) throw new Error('La reserva rompería una invariante de stock');
    return { onHand: row.on_hand, reserved: row.reserved };
  }

  private async insertReservation(manager: EntityManager, row: StockReservation): Promise<void> {
    const r = row.snapshot;
    await manager.query(INSERT_RESERVATION, [
      ...[r.id.value, r.variantId.value, r.holderRef?.value ?? null, r.lineNo, r.units],
      ...[r.status, r.rejectReason, r.expiresAt, r.createdAt, r.updatedAt, r.resolvedAt],
    ]);
  }

  private async resolveCommand(
    manager: EntityManager,
    command: ReservationCommand,
    decision: ReservationDecision,
    now: Date,
    movementId: MovementId | null = null
  ): Promise<void> {
    await manager.query(
      `UPDATE stock_commands SET status = $2, reject_reason = $3, resolved_at = $4
       WHERE id = $1 AND status = 'PENDING'`,
      [command.id.value, decision.outcome, decision.rejectReason, now]
    );
    if (decision.outcome === 'APPLIED') command.apply(movementId, now);
    else command.reject(decision.rejectReason as RejectReason, now);
  }

  // El hecho se guarda en la MISMA transacción que el cambio de la reserva y del stock.
  private async publish(
    manager: EntityManager,
    decision: ReservationDecision,
    holder: { holderRef: string; lineNo: number },
    availableAfter: number,
    now: Date
  ): Promise<void> {
    const row = decision.reservation as StockReservation;
    const input = {
      ...{ reservationId: row.id.value, ...holder, variantId: row.variantId.value },
      ...{ units: row.units, status: row.status },
    };
    const event = EVENTS[decision.fact!](input, availableAfter, now, decision.rejectReason);
    await this.outbox.publish(manager, {
      type: event.type,
      aggregateId: event.aggregateId,
      payload: event.toPayload() as unknown as Record<string, unknown>,
      occurredAt: now,
    });
  }

  private processed(command: ReservationCommand, decision: ReservationDecision): ProcessedCommand {
    const outcome = decision.outcome;
    return { kind: 'RESERVATION', command, reservation: decision.reservation, outcome };
  }
}

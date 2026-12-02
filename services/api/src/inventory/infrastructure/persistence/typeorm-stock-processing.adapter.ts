import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type {
  ProcessedCommand,
  ProcessingDeciders,
  StockCommandProcessingPort,
  StockDecider,
} from '../../application/ports/inventory.ports.js';
import type { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import type { StockCommand } from '../../domain/entities/stock-command.entity.js';
import { EventOutbox } from '../../../shared/infrastructure/events/event-outbox.js';
import { StockLevel } from '../../domain/entities/stock-level.entity.js';
import { StockMovement } from '../../domain/entities/stock-movement.entity.js';
import {
  isReservationCommandType,
  RETRY_POLICY,
  type RejectReason,
} from '../../domain/value-objects/command-values.js';
import { NS_PROCESS } from '../../../shared/infrastructure/database/advisory-locks.js';
import { MovementId } from '../../domain/value-objects/ids.vo.js';
import { ReorderLevel } from '../../domain/value-objects/stock-values.vo.js';
import {
  type CommandRow,
  type LevelRow,
  rowsOf,
  toCommand,
  toLevel,
  toReservationCommand,
} from './inventory.rows.js';
import { ReservationCommandHandler } from './reservation-command.handler.js';
import { recordStockApplied, writeMovement } from './stock-writes.js';

interface Candidate {
  id: string;
  variant_id: string;
}

// El comando más antiguo de cada variante que ya le toque; los posteriores de esa variante esperan.
const CANDIDATES = `
  WITH oldest AS (
    SELECT DISTINCT ON (variant_id) id, variant_id, seq, available_at
    FROM stock_commands WHERE status = 'PENDING' ORDER BY variant_id, seq
  )
  SELECT id, variant_id FROM oldest WHERE available_at <= $1 ORDER BY seq LIMIT 50`;

// Se vuelve a comprobar dentro de la transacción: sigue PENDING, le toca y es el más antiguo de su variante.
const CLAIM = `
  SELECT * FROM stock_commands c
  WHERE c.id = $1 AND c.status = 'PENDING' AND c.available_at <= $2
    AND NOT EXISTS (SELECT 1 FROM stock_commands o
                    WHERE o.variant_id = c.variant_id AND o.status = 'PENDING' AND o.seq < c.seq)`;

// Un comando releído tras un fallo, todavía sin su resultado.
type Reread =
  | { kind: 'MOVEMENT'; command: StockCommand; movement: null }
  | { kind: 'RESERVATION'; command: ReservationCommand; reservation: null };

// Convierte la fila releída según su tipo: de movimiento o de reserva.
const toProcessed = (row: CommandRow): Reread =>
  isReservationCommandType(row.type)
    ? { kind: 'RESERVATION', command: toReservationCommand(row), reservation: null }
    : { kind: 'MOVEMENT', command: toCommand(row), movement: null };

@Injectable()
export class TypeOrmStockProcessingAdapter implements StockCommandProcessingPort {
  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: EventOutbox,
    private readonly reservations: ReservationCommandHandler
  ) {}

  async processNext(deciders: ProcessingDeciders, now: Date): Promise<ProcessedCommand | null> {
    const candidates: Candidate[] = await this.dataSource.query(CANDIDATES, [now]);
    for (const candidate of candidates) {
      const processed = await this.tryProcess(candidate, deciders, now);
      if (processed) return processed;
    }
    return null;
  }

  private async tryProcess(candidate: Candidate, deciders: ProcessingDeciders, now: Date) {
    const attempt = { count: 0 };
    try {
      return await this.dataSource.transaction((manager) =>
        this.inTransaction(manager, candidate, deciders, now, attempt)
      );
    } catch (error) {
      if (attempt.count === 0) throw error; // falló antes de contar el intento: no es del comando
      return this.failed(candidate.id, attempt.count, now);
    }
  }

  // Todo o nada: reclamar, contar el intento, decidir, aplicar al stock, movimiento y estado final.
  private async inTransaction(
    manager: EntityManager,
    candidate: Candidate,
    deciders: ProcessingDeciders,
    now: Date,
    attempt: { count: number }
  ): Promise<ProcessedCommand | null> {
    const lock = await manager.query('SELECT pg_try_advisory_xact_lock($1, hashtext($2)) AS ok', [
      NS_PROCESS,
      candidate.variant_id,
    ]);
    if (!lock[0].ok) return null; // otra instancia procesa esta variante
    const rows: CommandRow[] = await manager.query(CLAIM, [candidate.id, now]);
    if (!rows[0]) return null;
    attempt.count = await this.countAttempt(rows[0].id);
    return this.dispatchClaimed(manager, rows[0], deciders, now);
  }

  // Un carril, dos decisiones (D2): los movimientos siguen por `deciders.stock`; los comandos de
  // reserva van al manejador, en la misma transacción.
  private async dispatchClaimed(
    manager: EntityManager,
    row: CommandRow,
    deciders: ProcessingDeciders,
    now: Date
  ): Promise<ProcessedCommand> {
    if (isReservationCommandType(row.type))
      return this.reservations.handle(
        manager,
        toReservationCommand(row),
        deciders.reservation,
        now
      );
    return this.processMovement(manager, toCommand(row), deciders.stock, now);
  }

  // Lo que sigue al reclamo de un comando de movimiento: decidir y aplicar o rechazar.
  private async processMovement(
    manager: EntityManager,
    command: StockCommand,
    decide: StockDecider,
    now: Date
  ): Promise<ProcessedCommand> {
    const decision = decide(command, await this.levelOf(manager, command));
    return decision.kind === 'REJECT'
      ? this.reject(manager, command, decision.reason, now)
      : this.apply(manager, command, decision.delta, now);
  }

  // El intento se cuenta en una transacción propia ya confirmada (otra conexión): si el proceso
  // cae a mitad, el contador igual avanza y el máximo de intentos se cumple entre reinicios.
  private async countAttempt(id: string): Promise<number> {
    const result = await this.dataSource.query(
      'UPDATE stock_commands SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts',
      [id]
    );
    return rowsOf<{ attempts: number }>(result)[0]?.attempts ?? 0;
  }

  private async levelOf(manager: EntityManager, command: StockCommand): Promise<StockLevel> {
    const rows: LevelRow[] = await manager.query(
      'SELECT * FROM stock_levels WHERE variant_id = $1 FOR UPDATE',
      [command.variantId.value]
    );
    return rows[0] ? toLevel(rows[0]) : StockLevel.empty(command.variantId, ReorderLevel.of(0));
  }

  private async reject(
    manager: EntityManager,
    command: StockCommand,
    reason: RejectReason,
    now: Date
  ): Promise<ProcessedCommand> {
    await manager.query(
      `UPDATE stock_commands SET status = 'REJECTED', reject_reason = $2, resolved_at = $3
       WHERE id = $1 AND status = 'PENDING'`,
      [command.id.value, reason, now]
    );
    command.reject(reason, now);
    return { kind: 'MOVEMENT', command, movement: null, outcome: 'REJECTED' };
  }

  private async apply(
    manager: EntityManager,
    command: StockCommand,
    delta: number,
    now: Date
  ): Promise<ProcessedCommand> {
    const level = await this.changeStock(manager, command, delta, now);
    const movement = this.movementFor(command, delta, now, level.onHand);
    await writeMovement(manager, movement);
    await recordStockApplied(manager, this.outbox, movement, level.reserved);
    await manager.query(
      `UPDATE stock_commands SET status = 'APPLIED', movement_id = $2, resolved_at = $3
       WHERE id = $1 AND status = 'PENDING'`,
      [command.id.value, movement.id.value, now]
    );
    command.apply(movement.id, now);
    return { kind: 'MOVEMENT', command, movement, outcome: 'APPLIED' };
  }

  // Actualización condicional: la base nunca deja el stock negativo ni por debajo de lo reservado.
  private async changeStock(
    manager: EntityManager,
    command: StockCommand,
    delta: number,
    now: Date
  ): Promise<{ onHand: number; reserved: number }> {
    const id = command.variantId.value;
    await manager.query(
      'INSERT INTO stock_levels (variant_id) VALUES ($1) ON CONFLICT DO NOTHING',
      [id]
    );
    const updated = rowsOf(
      await manager.query(
        `UPDATE stock_levels SET on_hand = on_hand + $2::int, updated_at = $3
       WHERE variant_id = $1 AND on_hand + $2::int >= reserved RETURNING on_hand, reserved`,
        [id, delta, now]
      )
    );
    if (updated.length === 0) throw new Error('El cambio rompería una invariante de stock');
    const row = updated[0] as { on_hand: number; reserved: number };
    return { onHand: row.on_hand, reserved: row.reserved };
  }

  private movementFor(
    command: StockCommand,
    delta: number,
    now: Date,
    balanceAfter: number
  ): StockMovement {
    return StockMovement.restore({
      id: MovementId.generate(),
      variantId: command.variantId,
      commandId: command.id,
      type: command.type,
      typeCode: command.typeCode,
      delta,
      balanceAfter,
      reason: command.reason,
      operator: command.operator,
      occurredAt: now,
    });
  }

  // Fallo transitorio: reprograma con espera creciente; al agotar los intentos, REJECTED.
  private async failed(id: string, attempts: number, now: Date): Promise<ProcessedCommand> {
    const exhausted = attempts >= RETRY_POLICY.maxAttempts;
    if (exhausted) await this.markExhausted(id, now);
    else await this.scheduleRetry(id, new Date(now.getTime() + RETRY_POLICY.backoffMs(attempts)));
    const rows: CommandRow[] = await this.dataSource.query(
      'SELECT * FROM stock_commands WHERE id = $1',
      [id]
    );
    return { ...toProcessed(rows[0] as CommandRow), outcome: exhausted ? 'REJECTED' : 'RETRY' };
  }

  private async markExhausted(id: string, now: Date): Promise<void> {
    await this.dataSource.query(
      `UPDATE stock_commands SET status = 'REJECTED', reject_reason = 'PROCESSING_FAILED', resolved_at = $2
       WHERE id = $1 AND status = 'PENDING'`,
      [id, now]
    );
  }

  private async scheduleRetry(id: string, availableAt: Date): Promise<void> {
    await this.dataSource.query('UPDATE stock_commands SET available_at = $2 WHERE id = $1', [
      id,
      availableAt,
    ]);
  }
}

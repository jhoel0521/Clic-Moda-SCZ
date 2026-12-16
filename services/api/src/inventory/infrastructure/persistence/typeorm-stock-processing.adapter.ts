import { Injectable, Logger } from '@nestjs/common';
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
  ReservationRejected,
  ReservationSaleRejected,
  type ReservationEvent,
} from '../../domain/events/reservation-events.js';
import { parseExpireKey } from '../../domain/value-objects/expire-key.js';
import type { ReservationStatus } from '../../domain/value-objects/reservation-values.js';
import {
  isReservationCommandType,
  retryPolicyOf,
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
import { advanceExpiryGeneration } from './expiry-generation.js';
import { ReservationCommandHandler } from './reservation-command.handler.js';
import { recordStockApplied, writeMovement } from './stock-writes.js';

interface Candidate {
  id: string;
  variant_id: string;
  type: string;
}

// El comando más antiguo de cada variante que ya le toque; los posteriores de esa variante esperan.
const CANDIDATES = `
  WITH oldest AS (
    SELECT DISTINCT ON (variant_id) id, variant_id, type, seq, available_at
    FROM stock_commands WHERE status = 'PENDING' ORDER BY variant_id, seq
  )
  SELECT id, variant_id, type FROM oldest WHERE available_at <= $1 ORDER BY seq LIMIT 50`;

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

const FAILED = 'PROCESSING_FAILED' as const;

// Reserva, variante y unidades del comando agotado, para su aviso.
const exhaustedInput = (row: CommandRow) => ({
  reservationId: row.reservation_id as string,
  variantId: row.variant_id,
  units: row.quantity,
});

@Injectable()
export class TypeOrmStockProcessingAdapter implements StockCommandProcessingPort {
  private readonly logger = new Logger(TypeOrmStockProcessingAdapter.name);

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
      return this.failed(candidate, attempt.count, now);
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

  // Fallo transitorio: reprograma con espera creciente; al agotar los intentos, `exhaust`.
  private async failed(
    candidate: Candidate,
    attempts: number,
    now: Date
  ): Promise<ProcessedCommand> {
    const { id } = candidate;
    const policy = retryPolicyOf(candidate.type);
    if (attempts >= policy.maxAttempts) return this.exhaust(id, now);
    await this.scheduleRetry(id, new Date(now.getTime() + policy.backoffMs(attempts)));
    return { ...toProcessed(await this.reread(this.dataSource.manager, id)), outcome: 'RETRY' };
  }

  // Si registrar el agotamiento también falla (D2), el comando queda igual REJECTED con una sentencia
  // aparte, sin efectos ni aviso: así sale de la cabeza de la cola y las demás variantes siguen.
  private async exhaust(id: string, now: Date): Promise<ProcessedCommand> {
    try {
      return await this.exhaustInTransaction(id, now);
    } catch (error) {
      this.logger.error(`No se pudo registrar el agotamiento del comando ${id}`, error);
      await this.dataSource.query(
        `UPDATE stock_commands SET status = 'REJECTED', reject_reason = 'PROCESSING_FAILED', resolved_at = $2
         WHERE id = $1 AND status = 'PENDING'`,
        [id, now]
      );
      return {
        ...toProcessed(await this.reread(this.dataSource.manager, id)),
        outcome: 'REJECTED',
      };
    }
  }

  // Agotado (D2 «Reintentos agotados»): el comando pasa a REJECTED y, solo si este UPDATE lo cambió,
  // se registran en la misma transacción los efectos de su tipo.
  private exhaustInTransaction(id: string, now: Date): Promise<ProcessedCommand> {
    return this.dataSource.transaction(async (manager) => {
      const row = await this.markExhausted(manager, id, now);
      if (row) await this.recordExhausted(manager, row, now);
      return { ...toProcessed(row ?? (await this.reread(manager, id))), outcome: 'REJECTED' };
    });
  }

  private async reread(manager: EntityManager, id: string): Promise<CommandRow> {
    const rows: CommandRow[] = await manager.query('SELECT * FROM stock_commands WHERE id = $1', [
      id,
    ]);
    return rows[0] as CommandRow;
  }

  private async markExhausted(
    manager: EntityManager,
    id: string,
    now: Date
  ): Promise<CommandRow | null> {
    const result: unknown = await manager.query(
      `UPDATE stock_commands SET status = 'REJECTED', reject_reason = 'PROCESSING_FAILED', resolved_at = $2
       WHERE id = $1 AND status = 'PENDING' RETURNING *`,
      [id, now]
    );
    return rowsOf<CommandRow>(result)[0] ?? null;
  }

  private async recordExhausted(manager: EntityManager, row: CommandRow, now: Date): Promise<void> {
    if (row.type === 'RESERVE') await this.exhaustReserve(manager, row, now);
    else if (row.type === 'SELL') await this.exhaustSell(manager, row, now);
    else if (row.type === 'EXPIRE') await this.exhaustExpire(manager, row, now);
  }

  // La fila REJECTED con PROCESSING_FAILED, solo si no existe (una de cierre previo no se toca).
  private async exhaustReserve(manager: EntityManager, row: CommandRow, now: Date): Promise<void> {
    await manager.query(
      `INSERT INTO stock_reservations
         (id, variant_id, holder_ref, line_no, units, status, reject_reason, created_at, updated_at, resolved_at)
       VALUES ($1, $2, $3, $4, $5, 'REJECTED', 'PROCESSING_FAILED', $6, $6, $6)
       ON CONFLICT (id) DO NOTHING`,
      [row.reservation_id, row.variant_id, row.holder_ref, row.line_no, row.quantity, now]
    );
    const holder = { holderRef: row.holder_ref as string, lineNo: row.line_no as number };
    const input = { ...exhaustedInput(row), ...holder, status: 'REJECTED' as const };
    const available = await this.availableOf(manager, row.variant_id);
    await this.publishExhausted(manager, ReservationRejected.of(input, available, now, FAILED));
  }

  // La venta fallida queda anotada en la reserva viva; sin ella, no se guarda ni publica nada.
  private async exhaustSell(manager: EntityManager, row: CommandRow, now: Date): Promise<void> {
    const marked = rowsOf<{ holder_ref: string; line_no: number; status: ReservationStatus }>(
      await manager.query(
        `UPDATE stock_reservations SET sale_failed = true, updated_at = $2
         WHERE id = $1 AND status IN ('ACTIVE','FROZEN') RETURNING holder_ref, line_no, status`,
        [row.reservation_id, now]
      )
    )[0];
    if (!marked) return;
    const input = {
      ...exhaustedInput(row),
      ...{ holderRef: marked.holder_ref, lineNo: marked.line_no, status: marked.status },
    };
    const available = await this.availableOf(manager, row.variant_id);
    await this.publishExhausted(manager, ReservationSaleRejected.of(input, available, now, FAILED));
  }

  // Avanza la generación del vencimiento (D4) y registra el error con la reserva y su generación.
  private async exhaustExpire(manager: EntityManager, row: CommandRow, now: Date): Promise<void> {
    const key = row.idempotency_key as string;
    await advanceExpiryGeneration(manager, key, now);
    const generation = parseExpireKey(key)?.generation ?? 0;
    this.logger.error(
      `EXPIRE agotado: reserva ${row.reservation_id}, generación ${generation} (comando ${row.id})`
    );
  }

  private async availableOf(manager: EntityManager, variantId: string): Promise<number> {
    const rows: { available: number }[] = await manager.query(
      'SELECT on_hand - reserved AS available FROM stock_levels WHERE variant_id = $1',
      [variantId]
    );
    return rows[0]?.available ?? 0;
  }

  private async publishExhausted(manager: EntityManager, event: ReservationEvent): Promise<void> {
    await this.outbox.publish(manager, {
      type: event.type,
      aggregateId: event.aggregateId,
      payload: event.toPayload() as unknown as Record<string, unknown>,
      occurredAt: event.occurredAt,
    });
  }

  private async scheduleRetry(id: string, availableAt: Date): Promise<void> {
    await this.dataSource.query('UPDATE stock_commands SET available_at = $2 WHERE id = $1', [
      id,
      availableAt,
    ]);
  }
}

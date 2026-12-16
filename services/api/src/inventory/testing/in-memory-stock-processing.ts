import type {
  ProcessedCommand,
  ProcessingDeciders,
  ProcessOutcome,
  ReservationDecider,
  ReservationSettings,
  StockCommandProcessingPort,
} from '../application/ports/inventory.ports.js';
import { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import type { StockCommand } from '../domain/entities/stock-command.entity.js';
import { StockLevel } from '../domain/entities/stock-level.entity.js';
import { StockApplied } from '../domain/events/stock-applied.event.js';
import { StockReservation } from '../domain/entities/stock-reservation.entity.js';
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
} from '../domain/events/reservation-events.js';
import type { ReservationDecision, ReservationState } from '../domain/reservation-policy.js';
import type { RejectReason } from '../domain/value-objects/command-values.js';
import { StockMovement } from '../domain/entities/stock-movement.entity.js';
import { retryPolicyOf } from '../domain/value-objects/command-values.js';
import { parseExpireKey } from '../domain/value-objects/expire-key.js';
import { MovementId } from '../domain/value-objects/ids.vo.js';
import { ReorderLevel } from '../domain/value-objects/stock-values.vo.js';
import { TypeCode } from '../domain/value-objects/type-values.vo.js';
import { copyCommand } from './in-memory-stock-commands.repository.js';
import { copyLevel } from './in-memory-stock-levels.repository.js';
import { InMemoryStockStore } from './in-memory-stock-store.js';

// Un comando de la cola: de movimiento o de reserva (comparten carril y `seq`).
type Queued = StockCommand | ReservationCommand;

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

const copyReservationCommand = (command: ReservationCommand): ReservationCommand =>
  ReservationCommand.restore({ ...command.snapshot });

const copyReservation = (reservation: StockReservation): StockReservation =>
  StockReservation.restore({ ...reservation.snapshot });

const LIVE_OR_SOLD = ['ACTIVE', 'FROZEN', 'SOLD'];

// La misma regla que `advanceExpiryGeneration`: avanza solo si la clave es del vencimiento vigente
// y de la generación de la fila (D4). Devuelve si avanzó.
export function advanceExpiryInStore(
  store: InMemoryStockStore,
  key: string,
  resolvedAt: Date
): boolean {
  const parsed = parseExpireKey(key);
  const found = parsed && store.reservations.get(parsed.reservationId);
  if (!parsed || !found) return false;
  const row = copyReservation(found);
  if (!row.advanceExpiry(parsed.dueAtMs, parsed.generation, resolvedAt)) return false;
  store.reservations.set(row.id.value, row);
  return true;
}

// Reserva, variante y unidades del comando agotado, para su aviso.
const exhaustedInput = (command: ReservationCommand) => ({
  reservationId: command.reservationId.value,
  variantId: command.variantId.value,
  units: command.units.units,
});

// RESERVE lleva titular y línea; los demás los toman de la fila de la reserva (D2).
function holderOf(command: ReservationCommand, row: StockReservation | null = null) {
  const holderRef = command.holderRef ?? row?.holderRef;
  const lineNo = command.lineNo ?? row?.lineNo;
  return { holderRef: holderRef!.value, lineNo: lineNo! };
}

// Fake en memoria del puerto de procesamiento. Las reglas de orden y de reintento son las mismas que
// la prueba de contrato exige a la implementación con Postgres.
export class InMemoryStockProcessing implements StockCommandProcessingPort {
  constructor(
    private readonly store: InMemoryStockStore = new InMemoryStockStore(),
    private readonly settings: ReservationSettings = { ttlSeconds: 1800 }
  ) {}

  async processNext(deciders: ProcessingDeciders, now: Date): Promise<ProcessedCommand | null> {
    const candidate = this.candidate(now);
    if (!candidate) return null;
    candidate.scheduleRetry(candidate.attempts + 1, candidate.availableAt); // el intento cuenta ya
    try {
      return this.resolve(candidate, deciders, now);
    } catch {
      return this.failed(candidate, now);
    }
  }

  // Solo el más antiguo de cada variante es candidato; si no le toca aún, bloquea a los posteriores.
  private candidate(now: Date): Queued | null {
    const oldestByVariant = new Map<string, Queued>();
    const queued: Queued[] = [
      ...this.store.commands.values(),
      ...this.store.reservationCommands.values(),
    ];
    for (const command of queued.sort((a, b) => a.seq! - b.seq!)) {
      if (command.status === 'PENDING' && !oldestByVariant.has(command.variantId.value)) {
        oldestByVariant.set(command.variantId.value, command);
      }
    }
    const ready = [...oldestByVariant.values()].filter((c) => c.availableAt <= now);
    return ready.sort((a, b) => a.seq! - b.seq!)[0] ?? null;
  }

  // Todo o nada: el estado visible solo cambia cuando la decisión y el movimiento ya están listos.
  private resolve(command: Queued, deciders: ProcessingDeciders, now: Date): ProcessedCommand {
    if (command instanceof ReservationCommand)
      return this.resolveReservation(command, deciders.reservation, now);
    const level = this.levelOf(command);
    const decision = deciders.stock(copyCommand(command), copyLevel(level));
    if (decision.kind === 'REJECT') {
      command.reject(decision.reason, now);
      return {
        kind: 'MOVEMENT',
        command: copyCommand(command),
        movement: null,
        outcome: 'REJECTED',
      };
    }
    level.applyDelta(decision.delta);
    const movement = this.movementFor(command, decision.delta, level.onHand, now);
    command.apply(movement.id, now);
    this.store.levels.set(command.variantId.value, level);
    this.store.movements.push(movement);
    this.store.published.push(StockApplied.of(movement, level.reserved));
    return { kind: 'MOVEMENT', command: copyCommand(command), movement, outcome: 'APPLIED' };
  }

  // El mismo estado que lee el manejador de Postgres, y la misma decisión.
  private resolveReservation(
    command: ReservationCommand,
    decide: ReservationDecider,
    now: Date
  ): ProcessedCommand {
    const state = this.reservationState(command);
    const decision = decide(copyReservationCommand(command), state, now, this.settings);
    const level = this.levelAfter(state.level, decision);
    const sale = this.recordSale(command, decision, level, now);
    this.commitReservation(command, decision, level, { now, movementId: sale?.id ?? null });
    if (decision.rejectReason === 'NOT_DUE')
      advanceExpiryInStore(this.store, command.idempotencyKey.value, now);
    if (decision.fact)
      this.publishReservation(
        decision,
        holderOf(command, decision.reservation),
        level.available,
        now
      );
    const { reservation, outcome } = decision;
    return { kind: 'RESERVATION', command: copyReservationCommand(command), reservation, outcome };
  }

  private reservationState(command: ReservationCommand): ReservationState {
    const found = this.store.reservations.get(command.reservationId.value);
    const level = this.store.levels.get(command.variantId.value);
    const read = level ? copyLevel(level) : StockLevel.empty(command.variantId, ReorderLevel.of(0));
    const lineHeld = command.type === 'RESERVE' && this.lineHeld(command);
    return { reservation: found ? copyReservation(found) : null, lineHeld, level: read };
  }

  private lineHeld(command: ReservationCommand): boolean {
    return [...this.store.reservations.values()].some(
      (other) =>
        other.holderRef?.value === command.holderRef?.value &&
        other.lineNo === command.lineNo &&
        LIVE_OR_SOLD.includes(other.status) &&
        !other.id.equals(command.reservationId)
    );
  }

  // Las mismas condiciones que las sentencias de Postgres: sin cumplirlas, lanza (D2).
  private levelAfter(level: StockLevel, decision: ReservationDecision): StockLevel {
    const onHand = level.onHand + decision.onHandDelta;
    const reserved = level.reserved + decision.reservedDelta;
    if (reserved < 0 || onHand < reserved)
      throw new Error('El cambio rompería una invariante de stock');
    return StockLevel.restore({
      ...{ variantId: level.variantId, onHand, reserved },
      ...{ location: level.location, reorderLevel: level.reorderLevel },
    });
  }

  // Una venta aplicada escribe su movimiento WITHDRAW/SALE y `stock.applied` (D2).
  private recordSale(
    command: ReservationCommand,
    decision: ReservationDecision,
    level: StockLevel,
    now: Date
  ): StockMovement | null {
    if (command.type !== 'SELL' || decision.outcome !== 'APPLIED') return null;
    const movement = StockMovement.restore({
      ...{ id: MovementId.generate(), variantId: command.variantId, commandId: command.id },
      ...{ type: 'WITHDRAW', typeCode: TypeCode.of('SALE'), delta: decision.onHandDelta },
      ...{ balanceAfter: level.onHand, reason: command.reason, operator: command.operator },
      occurredAt: now,
    });
    this.store.movements.push(movement);
    this.store.published.push(StockApplied.of(movement, level.reserved));
    return movement;
  }

  private commitReservation(
    command: ReservationCommand,
    decision: ReservationDecision,
    level: StockLevel,
    { now, movementId }: { now: Date; movementId: MovementId | null }
  ): void {
    this.store.levels.set(command.variantId.value, level);
    if (decision.write !== 'NONE' && decision.reservation) {
      const row = copyReservation(decision.reservation);
      this.store.reservations.set(row.id.value, row);
    }
    if (decision.outcome === 'APPLIED') command.apply(movementId, now);
    else command.reject(decision.rejectReason as RejectReason, now);
  }

  private publishReservation(
    decision: ReservationDecision,
    holder: { holderRef: string; lineNo: number },
    availableAfter: number,
    now: Date
  ): void {
    const row = decision.reservation as StockReservation;
    const input = {
      ...{ reservationId: row.id.value, ...holder, variantId: row.variantId.value },
      ...{ units: row.units, status: row.status },
    };
    const event = EVENTS[decision.fact!](input, availableAfter, now, decision.rejectReason);
    this.store.published.push(event);
  }

  private movementFor(
    command: StockCommand,
    delta: number,
    balanceAfter: number,
    now: Date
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

  private failed(command: Queued, now: Date): ProcessedCommand {
    const policy = retryPolicyOf(command.type);
    if (command.attempts >= policy.maxAttempts) return this.exhaust(command, now);
    const retryAt = new Date(now.getTime() + policy.backoffMs(command.attempts));
    command.scheduleRetry(command.attempts, retryAt);
    return this.unresolved(command, 'RETRY');
  }

  // Agotado: solo si el comando sigue PENDING pasa a REJECTED y registra los efectos de su tipo.
  private exhaust(command: Queued, now: Date): ProcessedCommand {
    if (command.status !== 'PENDING') return this.unresolved(command, 'REJECTED');
    command.reject('PROCESSING_FAILED', now);
    try {
      if (command instanceof ReservationCommand) this.recordExhausted(command, now);
    } catch {
      // Igual que el adaptador: el comando queda REJECTED sin efectos ni aviso.
    }
    return this.unresolved(command, 'REJECTED');
  }

  private recordExhausted(command: ReservationCommand, now: Date): void {
    if (this.store.failExhaustionRecording) throw new Error('registro del agotamiento roto');
    if (command.type === 'RESERVE') this.exhaustReserve(command, now);
    else if (command.type === 'SELL') this.exhaustSell(command, now);
    else if (command.type === 'EXPIRE')
      advanceExpiryInStore(this.store, command.idempotencyKey.value, now);
  }

  // La fila REJECTED con PROCESSING_FAILED solo si no existe; el aviso se publica igual.
  private exhaustReserve(command: ReservationCommand, now: Date): void {
    const input = {
      ...{ id: command.reservationId, variantId: command.variantId, units: command.units.units },
      ...{ holderRef: command.holderRef!, lineNo: command.lineNo! },
    };
    const id = command.reservationId.value;
    if (!this.store.reservations.has(id))
      this.store.reservations.set(id, StockReservation.rejected(input, 'PROCESSING_FAILED', now));
    const event = { ...exhaustedInput(command), ...holderOf(command), status: 'REJECTED' as const };
    const available = this.availableOf(command);
    this.store.published.push(ReservationRejected.of(event, available, now, 'PROCESSING_FAILED'));
  }

  private exhaustSell(command: ReservationCommand, now: Date): void {
    const found = this.store.reservations.get(command.reservationId.value);
    const row = found ? copyReservation(found) : null;
    if (!row?.markSaleFailed(now)) return;
    this.store.reservations.set(row.id.value, row);
    const event = { ...exhaustedInput(command), ...holderOf(command, row), status: row.status };
    const available = this.availableOf(command);
    this.store.published.push(
      ReservationSaleRejected.of(event, available, now, 'PROCESSING_FAILED')
    );
  }

  private availableOf(command: ReservationCommand): number {
    return this.store.levels.get(command.variantId.value)?.available ?? 0;
  }

  // El resultado de un fallo, según el tipo del comando: sin movimiento ni fila de reserva.
  private unresolved(command: Queued, outcome: ProcessOutcome): ProcessedCommand {
    if (command instanceof ReservationCommand) {
      const copy = ReservationCommand.restore({ ...command.snapshot });
      return { kind: 'RESERVATION', command: copy, reservation: null, outcome };
    }
    return { kind: 'MOVEMENT', command: copyCommand(command), movement: null, outcome };
  }

  private levelOf(command: StockCommand): StockLevel {
    const existing = this.store.levels.get(command.variantId.value);
    return existing ? copyLevel(existing) : StockLevel.empty(command.variantId, ReorderLevel.of(0));
  }
}

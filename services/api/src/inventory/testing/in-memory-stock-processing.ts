import type {
  ProcessedCommand,
  ProcessingDeciders,
  ProcessOutcome,
  StockCommandProcessingPort,
} from '../application/ports/inventory.ports.js';
import { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import type { StockCommand } from '../domain/entities/stock-command.entity.js';
import { StockLevel } from '../domain/entities/stock-level.entity.js';
import { StockApplied } from '../domain/events/stock-applied.event.js';
import { StockMovement } from '../domain/entities/stock-movement.entity.js';
import { RETRY_POLICY } from '../domain/value-objects/command-values.js';
import { MovementId } from '../domain/value-objects/ids.vo.js';
import { ReorderLevel } from '../domain/value-objects/stock-values.vo.js';
import { copyCommand } from './in-memory-stock-commands.repository.js';
import { copyLevel } from './in-memory-stock-levels.repository.js';
import { InMemoryStockStore } from './in-memory-stock-store.js';

// Un comando de la cola: de movimiento o de reserva (comparten carril y `seq`).
type Queued = StockCommand | ReservationCommand;

// Fake en memoria del puerto de procesamiento. Las reglas de orden y de reintento son las mismas que
// la prueba de contrato exige a la implementación con Postgres.
export class InMemoryStockProcessing implements StockCommandProcessingPort {
  constructor(private readonly store: InMemoryStockStore = new InMemoryStockStore()) {}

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
  // Los comandos de reserva todavía no tienen manejador: fallan igual que en el adaptador.
  private resolve(command: Queued, deciders: ProcessingDeciders, now: Date): ProcessedCommand {
    if (command instanceof ReservationCommand)
      throw new Error('Comando de reserva sin manejador (tarea 5.8)');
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
    if (command.attempts >= RETRY_POLICY.maxAttempts) {
      command.reject('PROCESSING_FAILED', now);
      return this.unresolved(command, 'REJECTED');
    }
    const retryAt = new Date(now.getTime() + RETRY_POLICY.backoffMs(command.attempts));
    command.scheduleRetry(command.attempts, retryAt);
    return this.unresolved(command, 'RETRY');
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

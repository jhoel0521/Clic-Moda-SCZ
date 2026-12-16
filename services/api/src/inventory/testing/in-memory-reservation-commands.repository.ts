import { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import type { ReservationCommandsRepository } from '../domain/reservation-commands.repository.port.js';
import { InMemoryStockStore } from './in-memory-stock-store.js';

// Fake en memoria del puerto: la prueba de contrato garantiza que se comporta igual que Postgres.
export class InMemoryReservationCommands implements ReservationCommandsRepository {
  constructor(private readonly store: InMemoryStockStore = new InMemoryStockStore()) {}

  // Una clave presente en cualquiera de los dos grupos de comandos no crea nada.
  async enqueueAll(commands: ReservationCommand[]): Promise<number> {
    let created = 0;
    for (const command of commands) {
      if (this.keyTaken(command.idempotencyKey.value)) continue;
      const stored = ReservationCommand.restore({ ...command.snapshot, seq: this.store.nextSeq() });
      this.store.reservationCommands.set(stored.id.value, stored);
      created += 1;
    }
    return created;
  }

  // Todo o nada, como la transacción de Postgres: con una clave PENDING no escribe nada.
  async blockSales(sells: ReservationCommand[]): Promise<boolean> {
    const pending = [...this.store.reservationCommands.values()].some(
      (command) =>
        command.status === 'PENDING' &&
        sells.some((sell) => sell.idempotencyKey.equals(command.idempotencyKey))
    );
    if (pending) return false;
    for (const sell of sells) {
      if (this.keyTaken(sell.idempotencyKey.value)) continue;
      const stored = ReservationCommand.restore({ ...sell.snapshot, seq: this.store.nextSeq() });
      this.store.reservationCommands.set(stored.id.value, stored);
    }
    return true;
  }

  // Un RELEASE agotado vuelve a PENDING con 0 intentos; `ReservationCommand` no retrocede, así que
  // se reconstruye desde su fila, como hace el UPDATE de Postgres.
  async reopenExhausted(keys: string[], now: Date): Promise<number> {
    let reopened = 0;
    for (const command of this.store.reservationCommands.values()) {
      if (!keys.includes(command.idempotencyKey.value) || !this.exhaustedRelease(command)) continue;
      const reopenedProps = {
        ...command.snapshot,
        ...{ status: 'PENDING' as const, attempts: 0, rejectReason: null },
        ...{ resolvedAt: null, availableAt: now },
      };
      this.store.reservationCommands.set(
        command.id.value,
        ReservationCommand.restore(reopenedProps)
      );
      reopened += 1;
    }
    return reopened;
  }

  private exhaustedRelease(command: ReservationCommand): boolean {
    return (
      command.type === 'RELEASE' &&
      command.status === 'REJECTED' &&
      command.rejectReason === 'PROCESSING_FAILED'
    );
  }

  private keyTaken(key: string): boolean {
    const movements = [...this.store.commands.values()];
    const reservations = [...this.store.reservationCommands.values()];
    return (
      movements.some((command) => command.idempotencyKey?.value === key) ||
      reservations.some((command) => command.idempotencyKey.value === key)
    );
  }
}

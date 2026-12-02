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

  private keyTaken(key: string): boolean {
    const movements = [...this.store.commands.values()];
    const reservations = [...this.store.reservationCommands.values()];
    return (
      movements.some((command) => command.idempotencyKey?.value === key) ||
      reservations.some((command) => command.idempotencyKey.value === key)
    );
  }
}

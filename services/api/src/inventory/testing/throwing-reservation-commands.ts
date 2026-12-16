import type { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import type { ReservationCommandsRepository } from '../domain/reservation-commands.repository.port.js';

// Repositorio de comandos de prueba: delega en `inner` y lanza al encolar los de esas reservas.
export class ThrowingReservationCommands implements ReservationCommandsRepository {
  constructor(
    private readonly inner: ReservationCommandsRepository,
    private readonly reservationIds: Set<string>
  ) {}

  async enqueueAll(commands: ReservationCommand[]): Promise<number> {
    if (commands.some((command) => this.reservationIds.has(command.reservationId.value)))
      throw new Error('fallo simulado al encolar');
    return this.inner.enqueueAll(commands);
  }

  async blockSales(sells: ReservationCommand[]): Promise<boolean> {
    if (sells.some((command) => this.reservationIds.has(command.reservationId.value)))
      throw new Error('fallo simulado al bloquear ventas');
    return this.inner.blockSales(sells);
  }

  async reopenExhausted(keys: string[], now: Date): Promise<number> {
    const ids = [...this.reservationIds];
    if (keys.some((key) => ids.some((id) => key.endsWith(id))))
      throw new Error('fallo simulado al reabrir liberaciones');
    return this.inner.reopenExhausted(keys, now);
  }
}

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
}

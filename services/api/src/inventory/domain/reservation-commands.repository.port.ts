import type { ReservationCommand } from './entities/reservation-command.entity.js';

export interface ReservationCommandsRepository {
  // Cuántos comandos creó: una clave que ya existía no cuenta.
  enqueueAll(commands: ReservationCommand[]): Promise<number>;
}

export const RESERVATION_COMMANDS_REPOSITORY = Symbol('ReservationCommandsRepository');

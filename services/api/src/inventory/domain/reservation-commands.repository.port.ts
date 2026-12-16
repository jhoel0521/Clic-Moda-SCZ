import type { ReservationCommand } from './entities/reservation-command.entity.js';

export interface ReservationCommandsRepository {
  // Cuántos comandos creó: una clave que ya existía no cuenta.
  enqueueAll(commands: ReservationCommand[]): Promise<number>;
  // D4: registra cada SELL ya REJECTED (NOT_APPLICABLE) para que ninguno se encole después, todos en
  // una transacción y bajo el candado por variante de `enqueueAll`. Si alguna clave ya existe PENDING,
  // no escribe nada y devuelve false. Una clave que ya existe APPLIED o REJECTED no cambia.
  blockSales(sells: ReservationCommand[]): Promise<boolean>;
  // D8: vuelve a PENDING, con 0 intentos y sin motivo, los RELEASE de esas claves que quedaron
  // REJECTED con PROCESSING_FAILED. Devuelve cuántos reabrió.
  reopenExhausted(keys: string[], now: Date): Promise<number>;
}

export const RESERVATION_COMMANDS_REPOSITORY = Symbol('ReservationCommandsRepository');

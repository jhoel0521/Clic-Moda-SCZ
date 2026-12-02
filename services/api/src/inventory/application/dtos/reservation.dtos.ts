import type { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import type {
  CommandStatus,
  RejectReason,
  ReservationCommandType,
} from '../../domain/value-objects/command-values.js';

// Resultado de procesar un comando de reserva (D2 «Firmas»).
export interface ReservationCommandResult {
  readonly id: string;
  readonly type: ReservationCommandType;
  readonly reservationId: string;
  readonly status: CommandStatus;
  readonly rejectReason: RejectReason | null;
}

export const toReservationCommandResult = (
  command: ReservationCommand
): ReservationCommandResult => ({
  id: command.id.value,
  type: command.type,
  reservationId: command.reservationId.value,
  status: command.status,
  rejectReason: command.rejectReason,
});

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

// Un comando de reserva que pide el suscriptor de pedidos (D2 «Encolado»). Los ids llegan como texto.
export type ReservationCommandRequest =
  | {
      readonly type: 'RESERVE';
      readonly reservationId: string;
      readonly holderRef: string;
      readonly lineNo: number;
      readonly variantId: string;
      readonly units: number;
    }
  | {
      readonly type: 'RELEASE';
      readonly reservationId: string;
      readonly variantId: string;
      readonly units: number;
    }
  | {
      readonly type: 'SELL';
      readonly reservationId: string;
      readonly variantId: string;
      readonly units: number;
      readonly orderNumber: number;
      readonly confirmedBy: string;
    };

export interface EnqueueReservationCommands {
  readonly commands: readonly ReservationCommandRequest[];
}

export interface EnqueueReservationResult {
  readonly created: number;
}

// Resultado de una pasada del barrido (D4): comandos `EXPIRE` creados y las reservas cuyo encolado falló.
export interface SweepResult {
  readonly created: number;
  readonly failed: readonly { readonly reservationId: string; readonly error: unknown }[];
}

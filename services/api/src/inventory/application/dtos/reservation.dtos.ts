import type { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import type {
  ReservationRejectReason,
  ReservationStatus,
} from '../../domain/value-objects/reservation-values.js';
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

// Una reserva de un titular que el pedido pide bloquear o liberar: la forma de `ReservationRef`.
export interface HolderReservationRef {
  readonly reservationId: string;
  readonly variantId: string;
  readonly units: number;
}

// Una reserva de un titular, tal como la lee el pedido (D3). Los vencimientos son fechas.
export interface HolderReservationView {
  readonly reservationId: string;
  readonly lineNo: number;
  readonly status: ReservationStatus;
  readonly rejectReason: ReservationRejectReason | null;
  readonly expiresAt: Date | null;
  readonly frozenUntil: Date | null;
  readonly saleFailed: boolean;
  readonly salePending: boolean;
}

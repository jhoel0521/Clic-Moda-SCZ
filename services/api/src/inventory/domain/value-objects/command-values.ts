import { InvalidCommandTypeError } from '../errors/inventory.errors.js';

// Tipos de movimiento: ingreso de mercadería, salida y ajuste por conteo.
export const COMMAND_TYPES = ['RECEIVE', 'WITHDRAW', 'ADJUST'] as const;
export type CommandType = (typeof COMMAND_TYPES)[number];

// Comandos de reserva: una unión aparte, porque `CommandType` es la clase de los movimientos del personal.
export const RESERVATION_COMMAND_TYPES = ['RESERVE', 'RELEASE', 'EXPIRE', 'SELL'] as const;
export type ReservationCommandType = (typeof RESERVATION_COMMAND_TYPES)[number];

export function isReservationCommandType(raw: string): raw is ReservationCommandType {
  return RESERVATION_COMMAND_TYPES.some((type) => type === raw);
}

export function parseCommandType(raw: string): CommandType {
  const found = COMMAND_TYPES.find((type) => type === raw.trim().toUpperCase());
  if (!found) throw new InvalidCommandTypeError(raw);
  return found;
}

// Máquina de estados del comando: PENDING → APPLIED | REJECTED. Los dos finales no cambian.
export const COMMAND_STATUSES = ['PENDING', 'APPLIED', 'REJECTED'] as const;
export type CommandStatus = (typeof COMMAND_STATUSES)[number];

// Motivos por los que un comando queda REJECTED.
export const REJECT_REASONS = [
  'INSUFFICIENT_STOCK',
  'BELOW_RESERVED',
  'NO_CHANGE',
  'PROCESSING_FAILED',
  'NOT_APPLICABLE',
  'NOT_DUE',
  'LINE_ALREADY_HELD',
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

// Reintentos de procesamiento: máximo de intentos y espera creciente entre ellos.
export const RETRY_POLICY = {
  maxAttempts: 5,
  backoffMs: (attempt: number): number => 500 * 2 ** (attempt - 1),
} as const;

// Presupuesto paciente de la venta y la liberación (D7): 12 intentos con espera creciente y tope de
// 5 minutos. Entre el primero y el último pasan 811,5 s, unos 13,5 minutos.
export const PATIENT_RETRY_POLICY = {
  maxAttempts: 12,
  backoffMs: (attempt: number): number => Math.min(500 * 2 ** (attempt - 1), 300_000),
} as const;

const PATIENT_TYPES: readonly string[] = ['SELL', 'RELEASE'];

// La política de reintentos de un comando según su tipo: SELL y RELEASE esperan más que los demás.
export const retryPolicyOf = (type: string): typeof RETRY_POLICY | typeof PATIENT_RETRY_POLICY =>
  PATIENT_TYPES.includes(type) ? PATIENT_RETRY_POLICY : RETRY_POLICY;

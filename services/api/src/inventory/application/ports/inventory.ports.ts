import type { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import type { StockCommand } from '../../domain/entities/stock-command.entity.js';
import type { StockLevel } from '../../domain/entities/stock-level.entity.js';
import type { StockMovement } from '../../domain/entities/stock-movement.entity.js';
import type { StockReservation } from '../../domain/entities/stock-reservation.entity.js';
import type {
  ReservationDecision,
  ReservationSettings,
  ReservationState,
} from '../../domain/reservation-policy.js';
import type { StockDecision } from '../../domain/stock-policy.js';
import type { VariantId } from '../../domain/value-objects/ids.vo.js';
import type {
  InventorySummary,
  LowStockQuery,
  MovementPage,
  MovementsQuery,
  StockPage,
  StockQuery,
} from '../dtos/stock.dtos.js';

// ¿La variante existe y está activa? null si no existe. Lo implementa infraestructura con una
// consulta de solo lectura: `inventory` no importa código de `catalog`.
export interface VariantLookupPort {
  lookup(id: VariantId): Promise<{ readonly active: boolean } | null>;
}
export const VARIANT_LOOKUP = Symbol('VariantLookupPort');

export type StockDecider = (command: StockCommand, level: StockLevel) => StockDecision;

// Los tipos de la decisión viven en el dominio (`ReservationPolicy` los usa); aquí quedan el alias del
// decisor y el token de la configuración, que la infraestructura arma desde `ConfigService`.
export type { ReservationSettings };
export type ReservationDecider = (
  command: ReservationCommand,
  state: ReservationState,
  now: Date,
  settings: ReservationSettings
) => ReservationDecision;
export const RESERVATION_SETTINGS = Symbol('ReservationSettings');

// Los tiempos de «en cobro» (admin-orders-crm D3, D7): el tope desde la primera toma, el plazo normal
// al devolver y lo que suma un adjunto.
export interface CollectionHoldSettings {
  readonly capSeconds: number;
  readonly ttlSeconds: number;
  readonly extensionSeconds: number;
}
export const COLLECTION_HOLD_SETTINGS = Symbol('CollectionHoldSettings');

export type ProcessOutcome = 'APPLIED' | 'REJECTED' | 'RETRY';

// Los dos decisores del carril: uno para los movimientos y otro para las reservas (D2 «Firmas»).
export type ProcessingDeciders = { stock: StockDecider; reservation: ReservationDecider };

// RETRY: falló y volverá a intentarse; si agotó los intentos queda REJECTED (PROCESSING_FAILED).
// En RESERVATION, `reservation` es la fila tal como quedó (null si el comando no tocó ninguna).
export type ProcessedCommand =
  | {
      readonly kind: 'MOVEMENT';
      readonly command: StockCommand;
      readonly movement: StockMovement | null;
      readonly outcome: ProcessOutcome;
    }
  | {
      readonly kind: 'RESERVATION';
      readonly command: ReservationCommand;
      readonly reservation: StockReservation | null;
      readonly outcome: ProcessOutcome;
    };

// Procesa UN comando pendiente dentro de una sola transacción: reclamar, decidir, aplicar al stock,
// escribir el movimiento y fijar el estado final. Orden: solo el comando más antiguo de cada variante
// puede procesarse, y solo cuando le toca (`availableAt`); uno en espera de reintento bloquea a los
// posteriores de su variante. Devuelve null si no hay nada procesable.
export interface StockCommandProcessingPort {
  processNext(deciders: ProcessingDeciders, now: Date): Promise<ProcessedCommand | null>;
}
export const STOCK_COMMAND_PROCESSING = Symbol('StockCommandProcessingPort');

// Lecturas del almacén (modelo de lectura: une inventario con los datos del producto).
export interface StockQueryPort {
  listStock(query: StockQuery): Promise<StockPage>;
  listLowStock(query: LowStockQuery): Promise<StockPage>;
  listMovements(variantId: VariantId, query: MovementsQuery): Promise<MovementPage>;
  summary(): Promise<InventorySummary>;
}
export const STOCK_QUERY = Symbol('StockQueryPort');

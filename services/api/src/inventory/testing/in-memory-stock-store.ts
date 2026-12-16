import type { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import type { StockCommand } from '../domain/entities/stock-command.entity.js';
import type { StockReservation } from '../domain/entities/stock-reservation.entity.js';
import type { StockLevel } from '../domain/entities/stock-level.entity.js';
import type { ReservationEvent } from '../domain/events/reservation-events.js';
import type { StockApplied } from '../domain/events/stock-applied.event.js';
import type { StockMovement } from '../domain/entities/stock-movement.entity.js';

// Estado compartido de los fakes en memoria del inventario: los repositorios, el procesamiento y las
// consultas ven los mismos datos, igual que con una sola base de datos.
export class InMemoryStockStore {
  readonly commands = new Map<string, StockCommand>();
  // Comandos de reserva: comparten con `commands` la cola, el orden (`nextSeq`) y las claves.
  readonly reservationCommands = new Map<string, ReservationCommand>();
  readonly reservations = new Map<string, StockReservation>();
  readonly levels = new Map<string, StockLevel>();
  readonly movements: StockMovement[] = [];
  // Eventos que el procesamiento habría guardado en el outbox (el fake los junta aquí).
  readonly published: (StockApplied | ReservationEvent)[] = [];
  // Directorio de variantes (lo que `catalog` conoce): lo usa el modelo de lectura para unir datos.
  readonly variants = new Map<
    string,
    { sku: string; productName: string; size: string; color: string | null; active: boolean }
  >();
  // Si vale true, registrar los efectos de un comando agotado lanza antes de cambiar nada.
  failExhaustionRecording = false;
  private seq = 0;

  nextSeq(): number {
    this.seq += 1;
    return this.seq;
  }
}

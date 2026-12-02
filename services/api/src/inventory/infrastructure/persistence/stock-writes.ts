import type { EntityManager } from 'typeorm';
import type { StockMovement } from '../../domain/entities/stock-movement.entity.js';
import { StockApplied } from '../../domain/events/stock-applied.event.js';
import type { EventOutbox } from '../../../shared/infrastructure/events/event-outbox.js';

// Escrituras que comparten el procesamiento de los movimientos y la venta de una reserva.

export async function writeMovement(
  manager: EntityManager,
  movement: StockMovement
): Promise<void> {
  await manager.query(
    `INSERT INTO stock_movements (id, variant_id, command_id, type, delta, reason, operator, occurred_at, type_code, balance_after)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      movement.id.value,
      movement.variantId.value,
      movement.commandId.value,
      movement.type,
      movement.delta,
      movement.reason.value,
      movement.operator.value,
      movement.occurredAt,
      movement.typeCode.value,
      movement.balanceAfter,
    ]
  );
}

// El hecho se guarda en la MISMA transacción que el cambio: existen los dos o ninguno.
export async function recordStockApplied(
  manager: EntityManager,
  outbox: EventOutbox,
  movement: StockMovement,
  reserved: number
): Promise<void> {
  const event = StockApplied.of(movement, reserved);
  await outbox.publish(manager, {
    type: event.type,
    aggregateId: event.aggregateId,
    payload: event.toPayload() as unknown as Record<string, unknown>,
    occurredAt: movement.occurredAt,
  });
}

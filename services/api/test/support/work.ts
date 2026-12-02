import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CLOCK, type ClockPort } from '../../src/inventory/application/ports/inventory.ports.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { insertVariant } from '../inventory/inventory-sql.js';

// Avanza el trabajo pendiente (la cola de stock y la entrega de eventos) hasta que no quede nada que
// hacer ahora. Una entrega reprogramada a futuro por un fallo no se toma. Devuelve las vueltas dadas.
export async function drainAll(app: INestApplication, maxRounds = 10_000): Promise<number> {
  for (let round = 1; round <= maxRounds; round++) {
    const processed = await app.get(ProcessNextStockCommandUseCase).execute();
    const now = app.get<ClockPort>(CLOCK).now();
    const delivered = await app.get(EventDispatcher).dispatchOnce(now);
    if (processed === null && !delivered) return round;
  }
  throw new Error('drainAll no terminó');
}

// Crea una variante con `onHand` unidades en mano y devuelve su id como texto.
export async function stockedVariant(app: INestApplication, onHand: number): Promise<string> {
  const db = app.get(DataSource);
  const variantId = await insertVariant(db, {
    sku: `SKU-${randomUUID()}`,
    productName: `Producto ${randomUUID()}`,
  });
  await db.query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)', [
    variantId.value,
    onHand,
  ]);
  return variantId.value;
}

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { CLOCK, type ClockPort } from '../../src/shared/application/clock.port.js';
import { ProcessNextStockCommandUseCase } from '../../src/inventory/application/use-cases/process-next-stock-command.use-case.js';
import { ReconcileOpenOrdersUseCase } from '../../src/orders/application/use-cases/reconcile-open-orders.use-case.js';
import { SweepDueReservationsUseCase } from '../../src/inventory/application/use-cases/sweep-due-reservations.use-case.js';
import { FailStaleSendingUseCase } from '../../src/conversations/application/use-cases/fail-stale-sending.use-case.js';
import { ProcessInboundUseCase } from '../../src/conversations/application/use-cases/process-inbound.use-case.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { insertVariant } from '../inventory/inventory-sql.js';

// Una vuelta del trabajador de conversaciones: procesa un mensaje y pasa a «no se sabe» los envíos que
// nadie marcó. Devuelve si hubo algo que hacer.
async function conversationRound(app: INestApplication): Promise<boolean> {
  const processed = await app.get(ProcessInboundUseCase).execute();
  const stale = await app.get(FailStaleSendingUseCase).execute();
  return processed || stale > 0;
}

// Avanza los mensajes de las conversaciones hasta que no quede nada que hacer ahora.
export async function drainConversations(
  app: INestApplication,
  maxRounds = 10_000
): Promise<number> {
  for (let round = 1; round <= maxRounds; round++) {
    if (!(await conversationRound(app))) return round;
  }
  throw new Error('drainConversations no terminó');
}

// Avanza el trabajo pendiente (la cola de stock, la entrega de eventos y las conversaciones) hasta que no
// quede nada que hacer ahora. Una entrega reprogramada a futuro por un fallo no se toma. Devuelve las
// vueltas dadas.
export async function drainAll(app: INestApplication, maxRounds = 10_000): Promise<number> {
  for (let round = 1; round <= maxRounds; round++) {
    const processed = await app.get(ProcessNextStockCommandUseCase).execute();
    const now = app.get<ClockPort>(CLOCK).now();
    const delivered = await app.get(EventDispatcher).dispatchOnce(now);
    const chats = await conversationRound(app);
    if (processed === null && !delivered && !chats) return round;
  }
  throw new Error('drainAll no terminó');
}

// Una pasada completa de conciliación sobre todos los pedidos que la piden (los abiertos y los
// cerrados que retienen una reserva) y avanza el trabajo. Es lo que hace el trabajador de pedidos.
export async function reconcileAll(app: INestApplication): Promise<void> {
  let lastId: string | null = null;
  do {
    lastId = (await app.get(ReconcileOpenOrdersUseCase).execute(lastId)).lastId;
  } while (lastId !== null);
  await drainAll(app);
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

// Lleva las reservas ACTIVE a vencidas (todas, o solo las de `reservationIds`), corre una pasada del
// barrido y avanza el trabajo. Una FROZEN no vence, así que no se toca. Es el camino de las e2e con los
// trabajadores apagados.
export async function expireNow(app: INestApplication, reservationIds?: string[]): Promise<void> {
  const now = app.get<ClockPort>(CLOCK).now();
  const filter = reservationIds ? ' AND id = ANY($2::uuid[])' : '';
  await app.get(DataSource).query(
    `UPDATE stock_reservations SET expires_at = $1::timestamptz - interval '1 second'
     WHERE status = 'ACTIVE'${filter}`,
    reservationIds ? [now, reservationIds] : [now]
  );
  await app.get(SweepDueReservationsUseCase).execute();
  await drainAll(app);
}

// Mientras corre `work`, vacía las colas de a ratos: con `ORDER_SETTLE_WAIT_MS` activo, apartar un par espera a
// que la cola de existencias lo asiente y esa cola solo avanza si alguien la vacía.
export async function withSettlePump<T>(
  app: INestApplication<App>,
  work: () => Promise<T>
): Promise<T> {
  let done = false;
  const pump = (async () => {
    while (!done) {
      await drainAll(app);
      await reconcileAll(app);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  })();
  try {
    return await work();
  } finally {
    done = true;
    await pump;
  }
}

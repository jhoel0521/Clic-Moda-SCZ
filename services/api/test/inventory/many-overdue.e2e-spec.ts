import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import { resetCatalog, startApp } from '../support/http.js';
import { stockedVariant } from '../support/work.js';
import { insertReservation } from './inventory-sql.js';

const COUNT = 100;
let app: INestApplication<App>;

// Los trabajadores ya corren cuando se vacía el catálogo: si un TRUNCATE pierde un interbloqueo con
// uno de ellos, se repite (el trabajador reintenta solo en su siguiente vuelta).
async function resetCatalogRetrying(target: INestApplication<App>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await resetCatalog(target);
    } catch (error) {
      if (attempt === 5 || !String(error).includes('deadlock detected')) throw error;
    }
  }
}

beforeAll(async () => {
  const env = {
    ...{ STOCK_QUEUE_WORKER: 'on', RESERVATION_SWEEPER: 'on' },
    ...{ RESERVATION_SWEEP_MS: '30000' },
  };
  app = await startApp({ env });
  await resetCatalogRetrying(app);
}, 60_000);

afterAll(async () => {
  await app.close();
});

// Siembra 100 reservas ACTIVE de 1 par con el mismo vencimiento y sube las reservadas de la variante.
async function seedOverdue(variantId: string): Promise<Date> {
  const db = app.get(DataSource);
  const [{ now }] = (await db.query('SELECT now() AS now')) as { now: Date }[];
  const expiresAt = new Date(now.getTime() + 5000);
  await db.query('UPDATE stock_levels SET reserved = $2 WHERE variant_id = $1', [variantId, COUNT]);
  for (let n = 1; n <= COUNT; n++) {
    const input = {
      ...{ id: ReservationId.generate(), holderRef: HolderRef.of(`pedido-${n}`), lineNo: 1 },
      ...{ variantId: VariantId.of(variantId), units: 1 },
    };
    const props = { ...StockReservation.activate(input, now, 1).snapshot, expiresAt };
    await insertReservation(db, StockReservation.restore(props));
  }
  return expiresAt;
}

const availableOf = async (variantId: string): Promise<number> => {
  const rows: { available: number }[] = await app
    .get(DataSource)
    .query('SELECT on_hand - reserved AS available FROM stock_levels WHERE variant_id = $1', [
      variantId,
    ]);
  return rows[0]!.available;
};

// Sondea cada 500 ms hasta que los 100 pares vuelven al disponible; devuelve ese momento.
async function waitForAllReturned(variantId: string): Promise<number> {
  while ((await availableOf(variantId)) !== COUNT) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return Date.now();
}

describe('Reservas vencidas a la vez', () => {
  it('100 reservas vencidas vuelven al disponible en un minuto', async () => {
    const variantId = await stockedVariant(app, COUNT);
    const expiresAt = await seedOverdue(variantId);
    const returnedAt = await waitForAllReturned(variantId);

    expect(returnedAt - expiresAt.getTime()).toBeLessThanOrEqual(60_000);
    const db = app.get(DataSource);
    const [counts] = await db.query(
      "SELECT count(*)::int AS total, count(DISTINCT reservation_id)::int AS distinct_total FROM stock_commands WHERE type = 'EXPIRE'"
    );
    expect(counts).toEqual({ total: COUNT, distinct_total: COUNT });
    const [states] = await db.query(
      "SELECT count(*)::int AS expired FROM stock_reservations WHERE status = 'EXPIRED'"
    );
    expect(states.expired).toBe(COUNT);
  }, 90_000);
});

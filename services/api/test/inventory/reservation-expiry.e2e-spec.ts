import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { EnqueueReservationCommandUseCase } from '../../src/inventory/application/use-cases/enqueue-reservation-command.use-case.js';
import { ReservationId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { resetCatalog, startApp } from '../support/http.js';
import { drainAll, expireNow, stockedVariant } from '../support/work.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

const stateOf = async (reservationId: string) => {
  const rows: { status: string }[] = await app
    .get(DataSource)
    .query('SELECT status FROM stock_reservations WHERE id = $1', [reservationId]);
  return rows[0]?.status;
};

const reservedOf = async (variantId: string): Promise<number> => {
  const rows: { reserved: number }[] = await app
    .get(DataSource)
    .query('SELECT reserved FROM stock_levels WHERE variant_id = $1', [variantId]);
  return rows[0]!.reserved;
};

const expiredEvents = async (reservationId: string): Promise<number> => {
  const rows: unknown[] = await app
    .get(DataSource)
    .query("SELECT 1 FROM domain_events WHERE type = 'reservation.expired' AND aggregate_id = $1", [
      reservationId,
    ]);
  return rows.length;
};

describe('expireNow', () => {
  it('lleva una reserva ACTIVE a EXPIRED, devuelve el par y publica reservation.expired', async () => {
    await resetCatalog(app);
    const variantId = await stockedVariant(app, 1);
    const reservationId = ReservationId.generate().value;
    const reserve = { type: 'RESERVE', reservationId, holderRef: 'pedido-1', lineNo: 1 } as const;
    await app
      .get(EnqueueReservationCommandUseCase)
      .execute({ commands: [{ ...reserve, variantId, units: 1 }] });
    await drainAll(app);
    expect([await stateOf(reservationId), await reservedOf(variantId)]).toEqual(['ACTIVE', 1]);

    await expireNow(app);

    expect([await stateOf(reservationId), await reservedOf(variantId)]).toEqual(['EXPIRED', 0]);
    expect(await expiredEvents(reservationId)).toBe(1);
  });
});

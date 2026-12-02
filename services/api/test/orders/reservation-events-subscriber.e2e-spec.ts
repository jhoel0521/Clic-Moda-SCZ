import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationActivated } from '../../src/inventory/domain/events/reservation-events.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import { EventOutbox } from '../../src/shared/infrastructure/events/event-outbox.js';
import { insertReservation } from '../inventory/inventory-sql.js';
import { resetCatalog, startApp } from '../support/http.js';
import { drainAll, stockedVariant } from '../support/work.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);

interface Placed {
  orderId: string;
  reservationId: string;
  variantId: string;
}

// Un pedido RESERVING de un par con su reserva ACTIVE sembrada en la base. La entrega de su
// order.placed a inventario se quita: el pedido solo puede salir de RESERVING por el aviso.
async function reservingWithActive(): Promise<Placed> {
  const variantId = await stockedVariant(app, 3);
  const { order } = await app.get(PlaceOrderUseCase).execute({
    ...{ source: 'STAFF', customer: { phone: '+59170000001', name: null }, cartCode: null },
    ...{ lines: [{ variantId, units: 1 }], deliveryMode: 'PICKUP', ref: null },
    ...{ recipientName: null, idempotencyKey: `clave-${randomUUID()}`, createdBy: null },
  });
  await db().query("DELETE FROM event_deliveries WHERE subscriber = 'inventory.order-events'");
  return { orderId: order.id, reservationId: await lineReservation(order.id), variantId };
}

const lineReservation = async (orderId: string): Promise<string> =>
  (
    await db().query('SELECT reservation_id FROM order_lines WHERE order_id = $1 AND line_no = 1', [
      orderId,
    ])
  )[0].reservation_id;

async function seedActive(placed: Placed): Promise<void> {
  const input = {
    ...{ id: ReservationId.of(placed.reservationId), holderRef: HolderRef.of(placed.orderId) },
    ...{ lineNo: 1, variantId: VariantId.of(placed.variantId), units: 1 },
  };
  await insertReservation(db(), StockReservation.activate(input, new Date(), 1800));
}

// Publica a mano un reservation.activated con el payload real; `withHolder` false lo quita.
async function publishActivated(placed: Placed, withHolder: boolean): Promise<void> {
  const input = {
    ...{ reservationId: placed.reservationId, holderRef: placed.orderId, lineNo: 1 },
    ...{ variantId: placed.variantId, units: 1, status: 'ACTIVE' as const },
  };
  const event = ReservationActivated.of(input, 2, new Date());
  const { holderRef: _holder, ...withoutHolder } = event.toPayload();
  const payload = withHolder ? { ...event.toPayload() } : withoutHolder;
  const { type, aggregateId, occurredAt } = event;
  await db().transaction((manager) =>
    app.get(EventOutbox).publish(manager, { type, aggregateId, occurredAt, payload })
  );
}

const statusOf = async (orderId: string): Promise<string> =>
  (await db().query('SELECT status FROM orders WHERE id = $1', [orderId]))[0].status;

describe('Suscriptor de pedidos de los avisos de reserva', () => {
  it('un reservation.activated de un pedido RESERVING con su reserva ACTIVE lo deja RESERVED', async () => {
    const placed = await reservingWithActive();
    await seedActive(placed);
    await publishActivated(placed, true);
    expect(await statusOf(placed.orderId)).toBe('RESERVING');

    await drainAll(app);

    expect(await statusOf(placed.orderId)).toBe('RESERVED');
  }, 30_000);

  it('OL «Notice without a holder»: el pedido se encuentra por la reserva y queda RESERVED', async () => {
    const placed = await reservingWithActive();
    await seedActive(placed);
    await publishActivated(placed, false);

    await drainAll(app);

    expect(await statusOf(placed.orderId)).toBe('RESERVED');
  }, 30_000);
});

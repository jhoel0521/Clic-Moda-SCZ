import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { PlaceOrderLine } from '../../src/orders/application/dtos/order.dtos.js';
import { CancelOrderUseCase } from '../../src/orders/application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import type { OrderSource } from '../../src/orders/domain/value-objects/order-values.js';
import { drainAll, expireNow } from './work.js';

export interface TestOrder {
  lines: PlaceOrderLine[];
  source?: OrderSource;
  phone?: string;
  key?: string;
}

// Crea un pedido con `PlaceOrderUseCase` (clave aleatoria si no llega) y devuelve su id. Los casos de
// uso toman la hora de `CLOCK`, así que un reloj de prueba fija también la hora del pedido.
export async function placeTestOrder(app: INestApplication, order: TestOrder): Promise<string> {
  const { lines, source = 'STAFF', phone = '+59170000001' } = order;
  const { order: placed } = await app.get(PlaceOrderUseCase).execute({
    ...{ source, customer: { phone, name: null }, cartCode: null, lines },
    ...{ deliveryMode: 'PICKUP', ref: null, recipientName: null, createdBy: null },
    idempotencyKey: order.key ?? `clave-${randomUUID()}`,
  });
  return placed.id;
}

export type ReachableStatus = 'RESERVED' | 'CONFIRMING' | 'PAID' | 'EXPIRED' | 'CANCELLED';

// Las reservas vigentes de las líneas del pedido.
export async function reservationsOf(app: INestApplication, orderId: string): Promise<string[]> {
  const rows: { reservation_id: string }[] = await app
    .get(DataSource)
    .query('SELECT reservation_id FROM order_lines WHERE order_id = $1 ORDER BY line_no', [
      orderId,
    ]);
  return rows.map((row) => row.reservation_id);
}

async function confirm(app: INestApplication, orderId: string): Promise<void> {
  const command = { orderId, confirmedBy: randomUUID(), maxWaitMs: 0 };
  await app.get(ConfirmPaymentUseCase).execute(command);
}

// Lleva un pedido recién creado al estado pedido con los casos de uso, `drainAll` y `expireNow`
// (los trabajadores están apagados en las pruebas). Todo toma la hora de `CLOCK`.
export async function bringOrderTo(
  app: INestApplication,
  orderId: string,
  status: ReachableStatus
): Promise<void> {
  if (status === 'CANCELLED') {
    await app.get(CancelOrderUseCase).execute({ orderId, by: randomUUID() });
    return;
  }
  await drainAll(app);
  if (status === 'EXPIRED') {
    await expireNow(app, await reservationsOf(app, orderId));
    await drainAll(app);
    return;
  }
  if (status === 'RESERVED') return;
  await confirm(app, orderId);
  if (status === 'PAID') await drainAll(app);
}

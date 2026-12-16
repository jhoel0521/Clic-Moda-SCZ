import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  CHAT_ORDERS,
  type ChatOrdersPort,
} from '../../src/conversations/application/ports/chat-orders.port.js';
import { chatOrdersContract } from '../../src/conversations/testing/chat-orders.contract.js';
import { DEFAULT_RULES } from '../../src/conversations/testing/fake-chat-orders.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';

const clock = new FakeClock(new Date());
let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
});

afterAll(async () => {
  await app.close();
});

// Un pedido `RESERVED` real del teléfono, con una reserva `ACTIVE` por los casos de uso de `orders`.
async function seedHeldOrder(phone: string): Promise<string> {
  const variantId = await stockedVariant(app, 5);
  const id = await placeTestOrder(app, { lines: [{ variantId, units: 1 }], phone });
  await bringOrderTo(app, id, 'RESERVED');
  return id;
}

// El menor vencimiento de las reservas vigentes del pedido.
async function expiresAt(orderId: string): Promise<Date | null> {
  const rows: { expires_at: Date | null }[] = await app.get(DataSource).query(
    `SELECT min(sr.expires_at) AS expires_at FROM order_lines ol
     JOIN stock_reservations sr ON sr.id = ol.reservation_id AND sr.status = 'ACTIVE'
     WHERE ol.order_id = $1`,
    [orderId]
  );
  return rows[0]?.expires_at ?? null;
}

chatOrdersContract('ChatOrdersAdapter + Postgres', async () => {
  await resetCatalog(app);
  const port = app.get<ChatOrdersPort>(CHAT_ORDERS, { strict: false });
  return { port, clock, rules: DEFAULT_RULES, seedHeldOrder, expiresAt };
});

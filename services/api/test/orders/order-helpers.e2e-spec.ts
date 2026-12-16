import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { GetOrderUseCase } from '../../src/orders/application/use-cases/get-order.use-case.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder, type ReachableStatus } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';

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

const statusOf = async (orderId: string): Promise<string> =>
  (await app.get(GetOrderUseCase).execute({ orderId, onlyPaid: false })).status;

const STATUSES: ReachableStatus[] = ['RESERVED', 'CONFIRMING', 'PAID', 'EXPIRED', 'CANCELLED'];

describe('Ayudas para llevar un pedido a un estado', () => {
  it('placeTestOrder crea un pedido RESERVING', async () => {
    const variantId = await stockedVariant(app, 3);
    const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
    expect(await statusOf(orderId)).toBe('RESERVING');
  }, 30_000);

  for (const status of STATUSES) {
    it(`bringOrderTo lleva el pedido a ${status}`, async () => {
      const variantId = await stockedVariant(app, 3);
      const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });

      await bringOrderTo(app, orderId, status);

      expect(await statusOf(orderId)).toBe(status);
    }, 30_000);
  }
});

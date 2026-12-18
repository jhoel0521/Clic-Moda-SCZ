import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { AdvanceDeliveryUseCase } from '../../src/orders/application/use-cases/advance-delivery.use-case.js';
import { GetOrderUseCase } from '../../src/orders/application/use-cases/get-order.use-case.js';
import { OpenRefundUseCase } from '../../src/orders/application/use-cases/open-refund.use-case.js';
import { ReconcileOrderUseCase } from '../../src/orders/application/use-cases/reconcile-order.use-case.js';
import { SetDeliveryUseCase } from '../../src/orders/application/use-cases/set-delivery.use-case.js';
import { SettleRefundUseCase } from '../../src/orders/application/use-cases/settle-refund.use-case.js';
import {
  ORDERS_REPOSITORY,
  type OrdersRepository,
} from '../../src/orders/domain/orders.repository.port.js';
import {
  LIVE_CHANGES,
  type LiveChangesPort,
} from '../../src/shared/application/live/live-changes.port.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder, type ReachableStatus } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';

// Los avisos se miran con el puerto, sin HTTP: cada `watch` cuenta lo que le llega.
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

const ADDRESS = 'Calle Sucre 123, Equipetrol';
const live = (): LiveChangesPort => app.get<LiveChangesPort>(LIVE_CHANGES);

// Un pedido de recojo llevado al estado pedido; devuelve su id.
async function orderIn(status: ReachableStatus): Promise<string> {
  const variantId = await stockedVariant(app, 5);
  const id = await placeTestOrder(app, { lines: [{ variantId, units: 1 }] });
  await bringOrderTo(app, id, status);
  return id;
}

// Empieza a mirar un pedido; cada aviso suma un elemento a la lista.
function watch(orderId: string): number[] {
  const received: number[] = [];
  live().watch(`order:${orderId}`, null, () => received.push(Date.now()));
  return received;
}

const step = (orderId: string, to: 'PREPARED' | 'DELIVERED') =>
  app.get(AdvanceDeliveryUseCase).execute({ orderId, step: to, by: randomUUID(), onlyPaid: false });

const setMode = (orderId: string, deliveryMode: 'PICKUP' | 'DELIVERY') =>
  app.get(SetDeliveryUseCase).execute({
    ...{ orderId, deliveryMode, address: ADDRESS },
    ...{ by: randomUUID(), onlyPaid: false },
  });

const read = (orderId: string) => app.get(GetOrderUseCase).execute({ orderId, onlyPaid: false });

async function markedPrepared(): Promise<void> {
  const id = await orderIn('PAID');
  const received = watch(id);
  const before = Date.now();

  await step(id, 'PREPARED');

  expect(received).toHaveLength(1);
  expect((received[0] as number) - before).toBeLessThanOrEqual(2000);
}

async function upperCaseId(): Promise<void> {
  const id = await orderIn('PAID');
  const received = watch(id);
  const orders = app.get<OrdersRepository>(ORDERS_REPOSITORY);

  await orders.modify(
    id.toUpperCase(),
    (order) => order.markPrepared(randomUUID(), new Date()),
    new Date()
  );

  expect(received).toHaveLength(1);
}

async function changeNotSaved(): Promise<void> {
  const id = await orderIn('PAID');
  const received = watch(id);
  const orders = app.get<OrdersRepository>(ORDERS_REPOSITORY);
  const failing = orders.modify(
    id,
    (order) => {
      order.markPrepared(randomUUID(), new Date());
      throw new Error('falla después de cambiar el paso');
    },
    new Date()
  );

  await expect(failing).rejects.toThrow('falla después de cambiar');

  expect(received).toEqual([]);
  expect((await read(id)).deliveryStatus).toBe('PENDING');
}

async function reconciledWithoutChanges(): Promise<void> {
  const id = await orderIn('RESERVED');
  const received = watch(id);

  await app.get(ReconcileOrderUseCase).execute({ orderId: id, reservationId: null });

  expect(received).toEqual([]);
}

async function otherOrder(): Promise<void> {
  const [mine, other] = [await orderIn('PAID'), await orderIn('PAID')];
  const received = watch(mine);

  await step(other, 'PREPARED');

  expect(received).toEqual([]);
}

async function whileDisconnected(): Promise<void> {
  const id = await orderIn('PAID');
  const release = live().watch(`order:${id}`, null, () => undefined);
  release();

  await step(id, 'PREPARED');
  const received = watch(id);

  expect((await read(id)).deliveryStatus).toBe('PREPARED');
  expect(received).toEqual([]);
}

async function twoAtOnce(): Promise<void> {
  const id = await orderIn('PAID');
  const received = watch(id);

  await Promise.all([step(id, 'PREPARED'), setMode(id, 'DELIVERY')]);

  expect(received).toHaveLength(2);
  expect(await read(id)).toMatchObject({ deliveryStatus: 'PREPARED', deliveryMode: 'DELIVERY' });
}

// Abrir una devolución y registrarla son dos cambios guardados del pedido: dos avisos a la página
// abierta (order-refunds D4).
async function refundRegistered(): Promise<void> {
  const id = await orderIn('PAID');
  const received = watch(id);
  const by = randomUUID();
  const extra = { no: 1, kind: 'EXTRA', amountCents: 5000, note: 'Pagó dos veces' };

  await app.get(OpenRefundUseCase).execute({ orderId: id, by, ...extra });
  expect(received).toHaveLength(1);
  const done = { amountCents: 5000, method: 'QR', key: randomUUID() };
  await app.get(SettleRefundUseCase).execute({ orderId: id, no: '1', by, ...done });

  expect(received).toHaveLength(2);
}

describe('avisos al guardar un pedido (live-updates)', () => {
  it('OR registrar una devolución avisa a la página abierta', refundRegistered);
  it('LU «Order marked prepared»: avisa en 2 segundos o menos', markedPrepared);
  it(
    'LU «Order marked prepared»: con el id en mayúsculas avisa a quien mira el id en minúsculas',
    upperCaseId
  );
  it('LU «Change that was not saved»: sin aviso y sin cambio', changeNotSaved);
  it('LU «Reconciliation without changes»: sin aviso', reconciledWithoutChanges);
  it('LU «Change of another order»: sin aviso', otherOrder);
  it('LU «Change while disconnected»: al leer después se ve el cambio', whileDisconnected);
  it('LU «Two changes at once»: un aviso por cambio y la lectura ve los dos', twoAtOnce);
});

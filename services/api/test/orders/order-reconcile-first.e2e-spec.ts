import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { SweepDueReservationsUseCase } from '../../src/inventory/application/use-cases/sweep-due-reservations.use-case.js';
import { CancelOrderUseCase } from '../../src/orders/application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { ReconcileOpenOrdersUseCase } from '../../src/orders/application/use-cases/reconcile-open-orders.use-case.js';
import { OrderTransitionConflictError } from '../../src/orders/domain/errors/order.errors.js';
import {
  ORDERS_REPOSITORY,
  type OrdersRepository,
} from '../../src/orders/domain/orders.repository.port.js';
import { ReservationEventsSubscriber } from '../../src/orders/infrastructure/events/reservation-events.subscriber.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { exhaustDeliveries, failingSubscriber } from '../support/events.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder, reservationsOf } from '../support/orders.js';
import { drainAll, expireNow, stockedVariant } from '../support/work.js';

const ORDERS_SUBSCRIBER = 'orders.reservation-events';
let app: INestApplication<App>;
let clock: FakeClock;

const db = (): DataSource => app.get(DataSource);
const reconcileOpen = () => app.get(ReconcileOpenOrdersUseCase).execute(null);
const confirm = (orderId: string, confirmedBy: string = randomUUID()) =>
  app.get(ConfirmPaymentUseCase).execute({ orderId, confirmedBy, maxWaitMs: 0 });
const cancel = (orderId: string) =>
  app.get(CancelOrderUseCase).execute({ orderId, by: randomUUID() });

type OrderRow = {
  status: string;
  attempt: number;
  expire_reason: string | null;
  attention_reason: string | null;
  payment_claimed_by: string | null;
};
const orderRow = async (orderId: string): Promise<OrderRow> =>
  (
    await db().query(
      `SELECT status, attempt, expire_reason, attention_reason, payment_claimed_by
       FROM orders WHERE id = $1`,
      [orderId]
    )
  )[0];

const orderEvents = async (orderId: string): Promise<string[]> =>
  (
    await db().query(
      `SELECT CASE WHEN type = 'order.attention_required' THEN type || ':' || (payload->>'reason')
              ELSE type END AS event
       FROM domain_events WHERE aggregate_id = $1 ORDER BY seq`,
      [orderId]
    )
  ).map((row: { event: string }) => row.event);

// Un pedido de un par: con los avisos perdidos, lo deja RESERVED la conciliación periódica.
async function reservedWithoutNotices(): Promise<string> {
  const orderId = await placeTestOrder(app, {
    lines: [{ variantId: await stockedVariant(app, 3), units: 1 }],
  });
  await drainAll(app);
  await reconcileOpen();
  expect((await orderRow(orderId)).status).toBe('RESERVED');
  return orderId;
}

// Vence la reserva del pedido y su aviso reservation.expired queda en «necesita revisión».
async function expireLosingTheNotice(orderId: string): Promise<void> {
  await expireNow(app, await reservationsOf(app, orderId));
  await exhaustDeliveries(app, ORDERS_SUBSCRIBER);
  expect((await orderRow(orderId)).status).toBe('RESERVED');
}

function confirmCases(): void {
  it('OL «Confirm an order that the same call rejects»: REJECTED, 409 y PAYMENT_ON_CLOSED_ORDER', async () => {
    const orderId = await placeTestOrder(app, {
      lines: [{ variantId: await stockedVariant(app, 0), units: 1 }],
    });
    await drainAll(app);
    await exhaustDeliveries(app, ORDERS_SUBSCRIBER);
    expect((await orderRow(orderId)).status).toBe('RESERVING');
    const by = randomUUID();

    await expect(confirm(orderId, by)).rejects.toBeInstanceOf(OrderTransitionConflictError);

    expect(await orderRow(orderId)).toMatchObject({
      ...{ status: 'REJECTED', attention_reason: 'PAYMENT_ON_CLOSED_ORDER' },
      payment_claimed_by: by,
    });
  }, 30_000);
}

function latePaymentCases(): void {
  it('OL «Reserved order with an expired line is reconciled before paying late»', async () => {
    const orderId = await reservedWithoutNotices();
    await expireLosingTheNotice(orderId);

    await confirm(orderId);
    expect(await orderRow(orderId)).toMatchObject({
      status: 'RESERVING',
      attempt: 2,
      expire_reason: null,
    });
    await drainAll(app);
    await reconcileOpen();

    expect(await orderRow(orderId)).toMatchObject({
      status: 'RESERVED',
      attention_reason: 'PAYMENT_TO_CONFIRM',
    });
    const events = await orderEvents(orderId);
    expect(events).not.toContain('order.attention_required:EXPIRED_WITH_PAYMENT');
    expect(events.slice(-4, -2)).toEqual(['order.expired', 'order.placed']);
  }, 30_000);
}

function cancelCases(): void {
  it('OL «Cancel reconciles first»: pasa por EXPIRED con TTL y queda CANCELLED conservando TTL', async () => {
    const orderId = await reservedWithoutNotices();
    await expireLosingTheNotice(orderId);

    await cancel(orderId);

    expect(await orderRow(orderId)).toMatchObject({ status: 'CANCELLED', expire_reason: 'TTL' });
    expect((await orderEvents(orderId)).slice(-2)).toEqual(['order.expired', 'order.cancelled']);
  }, 30_000);

  it('OL «Cancel an order that reconciles to paid»: 409 y el pedido queda PAID', async () => {
    const orderId = await reservedWithoutNotices();
    await confirm(orderId);
    await drainAll(app);
    await exhaustDeliveries(app, ORDERS_SUBSCRIBER);
    expect((await orderRow(orderId)).status).toBe('CONFIRMING');

    await expect(cancel(orderId)).rejects.toBeInstanceOf(OrderTransitionConflictError);

    expect((await orderRow(orderId)).status).toBe('PAID');
  }, 30_000);
}

describe('Pedido: acciones que concilian primero, con los avisos perdidos', () => {
  beforeAll(async () => {
    clock = new FakeClock(new Date());
    const failing = failingSubscriber(ORDERS_SUBSCRIBER);
    app = await startApp({
      overrides: [
        { token: CLOCK, useValue: clock },
        { token: ReservationEventsSubscriber, useValue: failing },
      ],
      beforeInit: (current) => current.get(EventSubscriberRegistry).register(failing),
    });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetCatalog(app);
  });

  describe('confirmar', confirmCases);
  describe('pago tardío', latePaymentCases);
  describe('cancelar', cancelCases);
});

// El segundo `modify` de «Confirmar pago» falla, como si el proceso cayera tras anotar el pago.
async function confirmCrashingOnSecondSave(orderId: string): Promise<void> {
  const repository = app.get<OrdersRepository>(ORDERS_REPOSITORY);
  const real = repository.modify.bind(repository);
  const spy = vi.spyOn(repository, 'modify');
  spy.mockImplementationOnce(real).mockImplementationOnce(async () => {
    throw new Error('caída simulada tras anotar el pago');
  });
  try {
    await expect(confirm(orderId)).rejects.toThrow('caída simulada');
  } finally {
    spy.mockRestore();
  }
}

function crashCases(): void {
  it('OL «Crash after claiming and nobody confirms again»: sigue RESERVED con PAYMENT_TO_CONFIRM y la reserva FROZEN', async () => {
    const orderId = await placeTestOrder(app, {
      lines: [{ variantId: await stockedVariant(app, 3), units: 1 }],
    });
    await bringOrderTo(app, orderId, 'RESERVED');
    await confirmCrashingOnSecondSave(orderId);
    expect((await orderRow(orderId)).status).toBe('RESERVED');

    clock.advance(2 * 3_600_000);
    await app.get(SweepDueReservationsUseCase).execute();
    await drainAll(app);
    await reconcileOpen();

    expect(await orderRow(orderId)).toMatchObject({
      ...{ status: 'RESERVED', expire_reason: null },
      attention_reason: 'PAYMENT_TO_CONFIRM',
    });
    const [reservationId] = await reservationsOf(app, orderId);
    const rows = await db().query('SELECT status FROM stock_reservations WHERE id = $1', [
      reservationId,
    ]);
    expect(rows[0].status).toBe('FROZEN');
    expect(await orderEvents(orderId)).toContain('order.attention_required:PAYMENT_TO_CONFIRM');
  }, 30_000);
}

describe('Pedido: caída tras anotar el pago', () => {
  beforeAll(async () => {
    clock = new FakeClock(new Date());
    app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetCatalog(app);
  });

  describe('nadie confirma otra vez', crashCases);
});

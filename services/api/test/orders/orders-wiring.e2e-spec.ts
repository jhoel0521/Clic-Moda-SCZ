import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { StockReservation } from '../../src/inventory/domain/entities/stock-reservation.entity.js';
import { ReservationId, VariantId } from '../../src/inventory/domain/value-objects/ids.vo.js';
import { HolderRef } from '../../src/inventory/domain/value-objects/reservation-values.js';
import type { PlaceOrderCommand } from '../../src/orders/application/dtos/order.dtos.js';
import { CATALOG_PRICING } from '../../src/orders/application/ports/catalog-pricing.port.js';
import { ORDER_DESK_READER } from '../../src/orders/domain/order-desk.reader.port.js';
import { LINE_DESCRIPTIONS } from '../../src/orders/application/ports/line-descriptions.port.js';
import { CUSTOMER_DIRECTORY } from '../../src/orders/application/ports/customer-directory.port.js';
import { ORDER_RESERVATIONS } from '../../src/orders/application/ports/order-reservations.port.js';
import { ORDER_SETTINGS } from '../../src/orders/application/ports/order-settings.js';
import { SETTLE_WAITER } from '../../src/orders/application/ports/settle-waiter.port.js';
import { CancelOrderUseCase } from '../../src/orders/application/use-cases/cancel-order.use-case.js';
import { ConfirmPaymentUseCase } from '../../src/orders/application/use-cases/confirm-payment.use-case.js';
import { DescribeOrderLinesUseCase } from '../../src/orders/application/use-cases/describe-order-lines.use-case.js';
import { GetOrderContactUseCase } from '../../src/orders/application/use-cases/get-order-contact.use-case.js';
import { GetOrderUseCase } from '../../src/orders/application/use-cases/get-order.use-case.js';
import { IssueCartUseCase } from '../../src/orders/application/use-cases/issue-cart.use-case.js';
import { ListOrdersUseCase } from '../../src/orders/application/use-cases/list-orders.use-case.js';
import { PlaceWebOrderUseCase } from '../../src/orders/application/use-cases/place-web-order.use-case.js';
import { GetCheckoutRulesUseCase } from '../../src/orders/application/use-cases/get-checkout-rules.use-case.js';
import { GetPublicOrderUseCase } from '../../src/orders/application/use-cases/get-public-order.use-case.js';
import {
  ExtendChatOrdersForAttachmentUseCase,
  HoldChatOrdersUseCase,
  ReleaseChatOrdersHoldUseCase,
} from '../../src/orders/application/use-cases/chat-order-holds.use-cases.js';
import { FindChatOrderUseCase } from '../../src/orders/application/use-cases/find-chat-order.use-case.js';
import { LinkWebOrdersByPhoneUseCase } from '../../src/orders/application/use-cases/link-web-orders-by-phone.use-case.js';
import { ListChatOrdersUseCase } from '../../src/orders/application/use-cases/list-chat-orders.use-case.js';
import { PlaceOrderUseCase } from '../../src/orders/application/use-cases/place-order.use-case.js';
import { ReadCartUseCase } from '../../src/orders/application/use-cases/read-cart.use-case.js';
import { ReconcileOpenOrdersUseCase } from '../../src/orders/application/use-cases/reconcile-open-orders.use-case.js';
import { ReconcileOrderUseCase } from '../../src/orders/application/use-cases/reconcile-order.use-case.js';
import { CARTS_REPOSITORY } from '../../src/orders/domain/carts.repository.port.js';
import { ORDERS_REPOSITORY } from '../../src/orders/domain/orders.repository.port.js';
import { OrdersModule } from '../../src/orders/orders.module.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { SLEEP } from '../../src/shared/infrastructure/clock/sleep.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { FakeSleep } from '../../src/shared/testing/fake-sleep.js';
import { insertReservation } from '../inventory/inventory-sql.js';
import { resetCatalog, startApp } from '../support/http.js';
import { stockedVariant } from '../support/work.js';

let app: INestApplication<App> | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const USE_CASES = [
  ...[PlaceOrderUseCase, ConfirmPaymentUseCase, CancelOrderUseCase, ReconcileOrderUseCase],
  ...[ReconcileOpenOrdersUseCase, GetOrderUseCase, GetOrderContactUseCase, IssueCartUseCase],
  ...[ReadCartUseCase, DescribeOrderLinesUseCase, ListOrdersUseCase],
  ...[PlaceWebOrderUseCase, GetPublicOrderUseCase, GetCheckoutRulesUseCase],
];

const TOKENS = [
  ...[ORDERS_REPOSITORY, CARTS_REPOSITORY, CATALOG_PRICING, ORDER_RESERVATIONS],
  ...[CUSTOMER_DIRECTORY, ORDER_SETTINGS, SETTLE_WAITER, LINE_DESCRIPTIONS],
  ORDER_DESK_READER,
];

// Solo lo que otro módulo importa: agent (pedidos y carrito), accounts (vincular pedidos web) y conversations (apartar).
const EXPORTED = [
  ...[PlaceOrderUseCase, ReadCartUseCase, FindChatOrderUseCase, ListChatOrdersUseCase],
  ...[LinkWebOrdersByPhoneUseCase, HoldChatOrdersUseCase],
  ...[ReleaseChatOrdersHoldUseCase, ExtendChatOrdersForAttachmentUseCase],
];

function providersCases(): void {
  it('app.get resuelve los casos de uso y todos los tokens de orders', async () => {
    app = await startApp();
    for (const token of [...USE_CASES, ...TOKENS]) expect(app.get(token)).toBeDefined();
  });

  it('OrdersModule exporta exactamente los ocho casos de uso que otro módulo usa', () => {
    const exported = Reflect.getMetadata('exports', OrdersModule) as unknown[];
    expect(exported).toHaveLength(EXPORTED.length);
    expect(new Set(exported)).toEqual(new Set(EXPORTED));
  });

  it('ORDER_SETTINGS toma la configuración de la prueba', async () => {
    app = await startApp();
    expect(app.get(ORDER_SETTINGS)).toEqual({
      ...{ maxPairsPerCustomer: 2, settleWaitMs: 0, settlePollMs: 100 },
      ...{
        reservingTimeoutSeconds: 120,
        cartMaxLines: 10,
        cartMaxUnits: 10,
        cartTtlSeconds: 86400,
      },
      ...{ holdSeconds: 1800, webHoldPairsLimit: 200 },
    });
  });
}

function settingsCases(): void {
  it('ORDER_SETTINGS toma holdSeconds y webHoldPairsLimit de la configuración', async () => {
    const env = { RESERVATION_TTL_SECONDS: '900', ORDER_RESERVING_TIMEOUT_SECONDS: '5' };
    app = await startApp({ env: { ...env, WEB_HOLD_PAIRS_LIMIT: '50' } });

    expect(app.get(ORDER_SETTINGS)).toMatchObject({ holdSeconds: 900, webHoldPairsLimit: 50 });
  });
}

// Un pedido STAFF de un par de una variante con stock.
async function placeCommand(current: INestApplication<App>): Promise<PlaceOrderCommand> {
  await resetCatalog(current);
  const variantId = await stockedVariant(current, 5);
  return {
    ...{ source: 'STAFF', customer: { phone: '+59170000001', name: null }, cartCode: null },
    ...{ lines: [{ variantId, units: 1 }], deliveryMode: 'PICKUP', ref: null },
    ...{ recipientName: null, idempotencyKey: `clave-${randomUUID()}`, createdBy: null },
  };
}

function placeCases(): void {
  it('OL «Shorter wait per call on create»: con maxWaitMs 0 devuelve RESERVING enseguida', async () => {
    app = await startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000' } });
    const command = await placeCommand(app);
    const started = Date.now();
    const { order } = await app.get(PlaceOrderUseCase).execute({ ...command, maxWaitMs: 0 });

    expect(order.status).toBe('RESERVING');
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('OL «Longer wait per call is capped»: maxWaitMs 60000 espera solo 1000 ms', async () => {
    const clock = new FakeClock();
    const sleep = new FakeSleep(clock);
    const overrides = [
      { token: CLOCK, useValue: clock },
      { token: SLEEP, useValue: sleep.sleep },
    ];
    app = await startApp({ env: { ORDER_SETTLE_WAIT_MS: '1000' }, overrides });
    const command = await placeCommand(app);
    const started = clock.now().getTime();
    const { order } = await app.get(PlaceOrderUseCase).execute({ ...command, maxWaitMs: 60_000 });

    expect(order.status).toBe('RESERVING');
    expect(clock.now().getTime() - started).toBe(1000);
  });
}

// Lleva el pedido a RESERVED sin suscriptores: su reserva ACTIVE en la base y una conciliación.
async function reserve(current: INestApplication<App>, orderId: string): Promise<void> {
  const db = current.get(DataSource);
  const [line]: { reservation_id: string; variant_id: string }[] = await db.query(
    'SELECT reservation_id, variant_id FROM order_lines WHERE order_id = $1 AND line_no = 1',
    [orderId]
  );
  const input = {
    ...{ id: ReservationId.of(line.reservation_id), holderRef: HolderRef.of(orderId) },
    ...{ lineNo: 1, variantId: VariantId.of(line.variant_id), units: 1 },
  };
  await insertReservation(db, StockReservation.activate(input, new Date(), 1800));
  await current.get(ReconcileOrderUseCase).execute({ orderId, reservationId: null });
}

function confirmCases(): void {
  it('OL «Shorter wait per call on confirm»: con maxWaitMs 0 devuelve CONFIRMING', async () => {
    app = await startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000' } });
    const command = await placeCommand(app);
    const placed = await app.get(PlaceOrderUseCase).execute({ ...command, maxWaitMs: 0 });
    await reserve(app, placed.order.id);
    const started = Date.now();
    const confirm = { orderId: placed.order.id, confirmedBy: randomUUID(), maxWaitMs: 0 };
    const order = await app.get(ConfirmPaymentUseCase).execute(confirm);

    expect(order.status).toBe('CONFIRMING');
    expect(Date.now() - started).toBeLessThan(1000);
  });
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// Una reserva ACTIVE de 1 par cuyo vencimiento ya pasó, de otro titular.
async function seedOverdue(current: INestApplication<App>): Promise<string> {
  const variantId = await stockedVariant(current, 5);
  const input = {
    ...{ id: ReservationId.generate(), holderRef: HolderRef.of('pedido-vencido') },
    ...{ lineNo: 1, variantId: VariantId.of(variantId), units: 1 },
  };
  const row = StockReservation.activate(input, new Date(Date.now() - 60_000), 1);
  await insertReservation(current.get(DataSource), row);
  return row.id.value;
}

const statusOf = async (db: DataSource, table: string, id: string): Promise<string> =>
  ((await db.query(`SELECT status FROM ${table} WHERE id = $1`, [id])) as { status: string }[])[0]
    .status;

const OFF_ENV = {
  ...{ RESERVATION_SWEEPER: 'off', RESERVATION_SWEEP_MS: '100' },
  ...{ ORDER_RESERVING_TIMEOUT_SECONDS: '5', STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'off' },
};

function sweepOffCases(): void {
  it('SR «Sweep turned off»: ni vence la reserva ni concilia el pedido', async () => {
    app = await startApp({ env: OFF_ENV });
    const command = await placeCommand(app);
    const reservationId = await seedOverdue(app);
    const { order } = await app.get(PlaceOrderUseCase).execute(command);
    await pause(7000);

    const db = app.get(DataSource);
    const expires: unknown[] = await db.query("SELECT 1 FROM stock_commands WHERE type = 'EXPIRE'");
    expect(expires).toEqual([]);
    expect(await statusOf(db, 'stock_reservations', reservationId)).toBe('ACTIVE');
    expect(await statusOf(db, 'orders', order.id)).toBe('RESERVING');
  }, 15_000);
}

// Sondea cada 100 ms, hasta `ms`, el estado y el motivo de vencimiento del pedido.
async function waitExpired(db: DataSource, orderId: string, ms: number) {
  const deadline = Date.now() + ms;
  let row: { status: string; expire_reason: string | null } | undefined;
  while (row?.status !== 'EXPIRED' && Date.now() < deadline) {
    await pause(100);
    [row] = await db.query('SELECT status, expire_reason FROM orders WHERE id = $1', [orderId]);
  }
  return row;
}

function reconcilerCases(): void {
  it('con la conciliación encendida, un RESERVING pasado el plazo queda EXPIRED en menos de 3 s', async () => {
    const env = { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '100' };
    app = await startApp({ env: { ...env, ORDER_RESERVING_TIMEOUT_SECONDS: '5' } });
    const { order } = await app.get(PlaceOrderUseCase).execute(await placeCommand(app));
    const db = app.get(DataSource);
    await db.query("UPDATE orders SET status_since = now() - interval '10 seconds' WHERE id = $1", [
      order.id,
    ]);

    const row = await waitExpired(db, order.id, 3000);
    expect(row).toEqual({ status: 'EXPIRED', expire_reason: 'RESERVING_TIMEOUT' });
  }, 10_000);

  it('cerrar la app no espera la pausa', async () => {
    app = await startApp({ env: { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000' } });
    await resetCatalog(app);
    await pause(300);
    const started = Date.now();
    await app.close();
    app = undefined;

    expect(Date.now() - started).toBeLessThan(2000);
  });
}

describe('Cableado de pedidos', () => {
  describe('proveedores y exportaciones', providersCases);
  describe('valores de configuración', settingsCases);
  describe('espera al crear', placeCases);
  describe('espera al confirmar', confirmCases);
  describe('conciliación apagada', sweepOffCases);
  describe('conciliación periódica', reconcilerCases);
});

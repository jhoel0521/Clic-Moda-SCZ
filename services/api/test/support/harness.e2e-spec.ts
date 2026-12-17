import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { EnqueueStockCommand } from '../../src/inventory/application/dtos/stock.dtos.js';
import { EnqueueStockCommandUseCase } from '../../src/inventory/application/use-cases/enqueue-stock-command.use-case.js';
import { StockCommandProcessor } from '../../src/inventory/infrastructure/queue/stock-command-processor.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { EventOutbox } from '../../src/shared/infrastructure/events/event-outbox.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { testLinkCode } from '../orders/orders-sql.js';
import { delayDeliveries, exhaustDeliveries, failingSubscriber } from './events.js';
import { resetCatalog, startApp } from './http.js';
import { resetDatabase } from './identity.js';
import { drainAll, stockedVariant } from './work.js';

let app: INestApplication<App>;

afterEach(async () => {
  await app.close();
});

const TABLES_TO_RESET = ['customers', 'orders', 'order_lines', 'carts', 'stock_reservations'];

async function seedOrderTables(db: DataSource): Promise<void> {
  const [customerId, orderId, reservationId] = [randomUUID(), randomUUID(), randomUUID()];
  const variant = (await insertVariant(db, { sku: 'RESET-1', productName: 'Reset' })).value;
  await db.query('INSERT INTO customers (id, phone) VALUES ($1, $2)', [customerId, '59170000003']);
  await db.query(
    `INSERT INTO orders (id, customer_id, source, status, delivery_mode, attempt, status_since, idempotency_key, request_hash, link_code)
     VALUES ($1, $2, 'STAFF', 'RESERVING', 'PICKUP', 1, now(), 'reset-1', repeat('a', 64), $3)`,
    [orderId, customerId, testLinkCode()]
  );
  await db.query(
    `INSERT INTO order_lines (order_id, line_no, variant_id, units, price_cents, sku, reservation_id, reservation_status)
     VALUES ($1, 1, $2, 1, 100, 'RESET-1', $3, 'REQUESTED')`,
    [orderId, variant, reservationId]
  );
  await seedCartAndReservation(db, [variant, reservationId]);
}

async function seedCartAndReservation(db: DataSource, [variant, reservationId]: string[]) {
  await db.query(
    `INSERT INTO carts (code, lines, expires_at) VALUES ('ABCD2345', '[]', now() + interval '1 hour')`
  );
  await db.query(
    `INSERT INTO stock_reservations (id, variant_id, holder_ref, line_no, units, status, expires_at)
     VALUES ($1, $2, 'h-1', 1, 1, 'ACTIVE', now() + interval '1 hour')`,
    [reservationId, variant]
  );
}

async function registered(name: string): Promise<number> {
  const sql = 'SELECT count(*)::int AS n FROM event_subscribers WHERE name = $1';
  const rows = await app.get(DataSource).query(sql, [name]);
  return rows[0].n;
}

describe('Registro de suscriptores tras vaciar la base', () => {
  it('resetCatalog y resetDatabase vuelven a registrar los suscriptores', async () => {
    app = await startApp();
    const subscriber = { name: 'prueba.registro', handle: async () => {} };
    app.get(EventSubscriberRegistry).register(subscriber);
    await resetCatalog(app);
    expect(await registered('prueba.registro')).toBe(1);
    await resetDatabase(app);
    expect(await registered('prueba.registro')).toBe(1);
  });

  it('useTestDatabase apaga el barrido y no espera', async () => {
    app = await startApp();
    expect(process.env.RESERVATION_SWEEPER).toBe('off');
    expect(process.env.ORDER_SETTLE_WAIT_MS).toBe('0');
  });
});

describe('resetCatalog con las tablas de pedidos', () => {
  it('resetCatalog vacía las tablas nuevas', async () => {
    app = await startApp();
    await seedOrderTables(app.get(DataSource));
    await resetCatalog(app);
    for (const table of TABLES_TO_RESET) {
      const rows = await app.get(DataSource).query(`SELECT count(*)::int AS n FROM ${table}`);
      expect([table, rows[0].n]).toEqual([table, 0]);
    }
  });

  it('resetCatalog vacía customers', async () => {
    app = await startApp();
    const sql = 'INSERT INTO customers (id, phone) VALUES ($1, $2)';
    await app.get(DataSource).query(sql, [randomUUID(), '59170000002']);
    await resetCatalog(app);
    const rows = await app.get(DataSource).query('SELECT count(*)::int AS n FROM customers');
    expect(rows[0].n).toBe(0);
  });
});

describe('startApp con env y overrides', () => {
  it('startApp con env cambia la configuración que ve la app', async () => {
    app = await startApp({ env: { STOCK_QUEUE_WORKER: 'on', STOCK_QUEUE_POLL_MS: '777' } });
    const config = app.get(ConfigService);
    expect(config.get('STOCK_QUEUE_WORKER')).toBe('on');
    expect(config.get('STOCK_QUEUE_POLL_MS')).toBe(777);
    expect(app.get(StockCommandProcessor)).toBeDefined();
  });

  it('overrides se aplica antes de compilar', async () => {
    const registroDePrueba = new EventSubscriberRegistry();
    const overrides = [{ token: EventSubscriberRegistry, useValue: registroDePrueba }];
    app = await startApp({ overrides });
    expect(app.get(EventSubscriberRegistry)).toBe(registroDePrueba);
  });
});

describe('startApp con gancho', () => {
  it('beforeInit corre antes de iniciar', async () => {
    const order: string[] = [];
    const spy = vi
      .spyOn(EventDispatcher.prototype, 'onApplicationBootstrap')
      .mockImplementation(() => {
        order.push('bootstrap');
      });
    try {
      app = await startApp({ beforeInit: () => void order.push('beforeInit') });
    } finally {
      spy.mockRestore();
    }
    expect(order).toEqual(['beforeInit', 'bootstrap']);
  });
});

async function queryOne(sql: string, params: unknown[] = []): Promise<Record<string, unknown>> {
  const rows = await app.get(DataSource).query(sql, params);
  return rows[0];
}

async function enqueueReceive(variantId: string): Promise<string> {
  const command = new EnqueueStockCommand(variantId, 'RECEIVE', 3, 'Prueba harness', 'u-1');
  const result = await app.get(EnqueueStockCommandUseCase).execute(command);
  return result.command.id;
}

describe('Ayudas de trabajo', () => {
  it('drainAll aplica la cola y entrega los eventos', async () => {
    const received: string[] = [];
    const handle = async (event: { type: string }) => void received.push(event.type);
    const subscriber = { name: 'prueba.harness', handle };
    app = await startApp({
      beforeInit: (a) => a.get(EventSubscriberRegistry).register(subscriber),
    });
    await resetCatalog(app);
    const variantId = await stockedVariant(app, 0);
    const commandId = await enqueueReceive(variantId);
    await drainAll(app);
    const sql = 'SELECT status FROM stock_commands WHERE id = $1';
    expect((await queryOne(sql, [commandId])).status).toBe('APPLIED');
    const level = 'SELECT on_hand FROM stock_levels WHERE variant_id = $1';
    expect((await queryOne(level, [variantId])).on_hand).toBe(3);
    expect(received).toContain('stock.applied');
    const open = "SELECT count(*)::int AS n FROM event_deliveries WHERE status = 'pending'";
    expect((await queryOne(open)).n).toBe(0);
  });
});

async function startWithFailing(subscriber: ReturnType<typeof failingSubscriber>): Promise<void> {
  const beforeInit = (a: INestApplication<App>) =>
    a.get(EventSubscriberRegistry).register(subscriber);
  app = await startApp({ beforeInit });
  await resetCatalog(app);
  const event = {
    type: 'prueba.evento',
    aggregateId: randomUUID(),
    payload: {},
    occurredAt: new Date(),
  };
  await app.get(DataSource).transaction((manager) => app.get(EventOutbox).publish(manager, event));
}

describe('Suscriptor que falla', () => {
  it('exhaustDeliveries deja la entrega en necesita revisión tras 5 intentos', async () => {
    const subscriber = failingSubscriber('prueba.falla');
    await startWithFailing(subscriber);
    await exhaustDeliveries(app, 'prueba.falla');
    const sql = "SELECT status, attempts FROM event_deliveries WHERE subscriber = 'prueba.falla'";
    const row = await queryOne(sql);
    expect([row.status, row.attempts, subscriber.calls]).toEqual(['needs_review', 5, 5]);
  });

  it('delayDeliveries corre available_at y drainAll ya no la entrega', async () => {
    const subscriber = failingSubscriber('prueba.falla');
    await startWithFailing(subscriber);
    await delayDeliveries(app, 'prueba.falla', 3_600_000);
    await drainAll(app);
    expect(subscriber.calls).toBe(0);
  });
});

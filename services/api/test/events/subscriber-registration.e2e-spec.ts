import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { EventOutbox } from '../../src/shared/infrastructure/events/event-outbox.js';
import { newDataSource } from '../inventory/legacy-migrations.js';
import { startApp } from '../support/http.js';

const SUBSCRIBER = 'prueba.arranque';
const received: string[] = [];
let app: INestApplication<App>;

// Este archivo no usa resetCatalog, seedTokens ni resetDatabase: vuelven a registrar los suscriptores y
// ocultarían un onModuleInit roto.
beforeAll(async () => {
  const db = await newDataSource();
  await db.query('TRUNCATE event_subscribers CASCADE');
  await db.destroy();
});

afterEach(async () => {
  await app.close();
});

function boot(env?: Record<string, string>): Promise<INestApplication<App>> {
  const subscriber = {
    name: SUBSCRIBER,
    handle: async (event: { id: string }) => void received.push(event.id),
  };
  const beforeInit = (a: INestApplication<App>) =>
    a.get(EventSubscriberRegistry).register(subscriber);
  return startApp({ beforeInit, env });
}

function publishEvent(): Promise<string> {
  const event = {
    type: 'prueba.evento',
    aggregateId: randomUUID(),
    payload: {},
    occurredAt: new Date(),
  };
  return app.get(DataSource).transaction((m) => app.get(EventOutbox).publish(m, event));
}

async function deliveryStatus(eventId: string): Promise<string | undefined> {
  const sql = 'SELECT status FROM event_deliveries WHERE event_id = $1 AND subscriber = $2';
  const rows = await app.get(DataSource).query(sql, [eventId, SUBSCRIBER]);
  return rows[0]?.status;
}

describe('Registro de suscriptores al arrancar', () => {
  it('SE First request after start: queda registrado sin ninguna pasada', async () => {
    app = await boot();
    const sql = 'SELECT count(*)::int AS n FROM event_subscribers WHERE name = $1';
    expect((await app.get(DataSource).query(sql, [SUBSCRIBER]))[0].n).toBe(1);

    const eventId = await publishEvent();

    expect(await deliveryStatus(eventId)).toBe('pending');
  });

  it('SE Dispatcher off at start: la entrega queda pendiente y luego se ejecuta', async () => {
    app = await boot({ EVENT_DISPATCHER: 'off' });
    const eventId = await publishEvent();
    expect(await deliveryStatus(eventId)).toBe('pending');

    const dispatcher = app.get(EventDispatcher);
    while (await dispatcher.dispatchOnce()) continue;

    expect(await deliveryStatus(eventId)).toBe('executed');
    expect(received).toContain(eventId);
  });
});

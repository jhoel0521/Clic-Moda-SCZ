import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { StockCommandProcessor } from '../../src/inventory/infrastructure/queue/stock-command-processor.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { EventDispatcher } from '../../src/shared/infrastructure/events/event-dispatcher.js';
import { resetCatalog, startApp } from './http.js';
import { resetDatabase } from './identity.js';

let app: INestApplication<App>;

afterEach(async () => {
  await app.close();
});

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

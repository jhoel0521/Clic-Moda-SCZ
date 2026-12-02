import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { EventSubscriberRegistry } from '../../src/shared/application/events/event-subscriber.registry.js';
import { resetCatalog, startApp } from './http.js';
import { resetDatabase } from './identity.js';

describe('Soporte de pruebas (e2e)', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
  });

  async function registered(name: string): Promise<number> {
    const rows = await app
      .get(DataSource)
      .query('SELECT count(*)::int AS n FROM event_subscribers WHERE name = $1', [name]);
    return rows[0].n;
  }

  it('resetCatalog y resetDatabase vuelven a registrar los suscriptores', async () => {
    app = await startApp();
    app.get(EventSubscriberRegistry).register({ name: 'prueba.registro', handle: async () => {} });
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

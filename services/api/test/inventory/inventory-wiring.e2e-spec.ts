import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { RESERVATION_SETTINGS } from '../../src/inventory/application/ports/inventory.ports.js';
import { startApp } from '../support/http.js';

let app: INestApplication<App>;

afterEach(async () => {
  await app.close();
});

describe('Cableado de inventario', () => {
  it('RESERVATION_SETTINGS toma los valores por defecto de la configuración', async () => {
    app = await startApp();
    expect(app.get(RESERVATION_SETTINGS)).toEqual({ ttlSeconds: 1800, confirmHoldSeconds: 900 });
  });

  it('RESERVATION_SETTINGS refleja el TTL que fija la prueba', async () => {
    const env = { RESERVATION_TTL_SECONDS: '6', ORDER_RESERVING_TIMEOUT_SECONDS: '5' };
    app = await startApp({ env });
    expect(app.get(RESERVATION_SETTINGS)).toMatchObject({ ttlSeconds: 6 });
  });
});

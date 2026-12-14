import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { startApp } from '../support/http.js';

let app: INestApplication<App> | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const rules = (current: INestApplication<App>) =>
  request(current.getHttpServer()).get('/public/checkout-rules');

async function defaultRules(): Promise<void> {
  app = await startApp();

  const res = await rules(app).expect(200);

  expect(res.body).toEqual({ maxPairs: 2, maxLines: 10, holdSeconds: 1800 });
  expect(res.headers['cache-control']).toBe('public, max-age=15');
  expect(res.headers.etag).toMatch(/^"[0-9a-f]{40}"$/);
}

async function configuredRules(): Promise<void> {
  const env = { ORDER_MAX_PAIRS_PER_CUSTOMER: '3', RESERVATION_TTL_SECONDS: '900' };
  app = await startApp({ env });

  const res = await rules(app).expect(200);

  expect(res.body).toMatchObject({ maxPairs: 3, holdSeconds: 900 });
}

describe('GET /public/checkout-rules', () => {
  it('WC «Default rules»: los valores por defecto, con ETag y caché de 15 s', defaultRules);
  it('WC «Configured rules»: los valores de la configuración', configuredRules);
});

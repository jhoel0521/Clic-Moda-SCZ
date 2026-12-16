import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { startApp } from '../support/http.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ env: { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' } });
});

afterAll(async () => {
  await app.close();
});

// CA «Google not configured»
describe('Google sin credenciales', () => {
  it('GET /customer/auth/google/login responde 404', async () => {
    await request(app.getHttpServer()).get('/customer/auth/google/login').expect(404);
  });

  it('GET /public/account-options dice `google: false`, sin sesión y sin guardarse', async () => {
    const res = await request(app.getHttpServer()).get('/public/account-options').expect(200);

    expect(res.body).toEqual({ google: false });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('el regreso de Google tampoco abre nada: 400 sin la cookie de transacción', async () => {
    const res = await request(app.getHttpServer())
      .get('/customer/auth/google/callback?state=falso&code=falso')
      .expect(400);

    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { Role } from '../../src/identity/domain/value-objects/role.vo.js';
import { seedStaff } from '../support/identity.js';
import { seedTokens, startApp } from '../support/http.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ env: { CART_ISSUE_LIMIT: '1' } });
  await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

const login = (email: string, password: string) =>
  request(app.getHttpServer()).post('/auth/login').send({ email, password });

describe('límite de inicio de sesión con el módulo de límites compartido', () => {
  it('5 intentos fallidos con el mismo correo dan 401 y el sexto 429', async () => {
    await seedStaff(app, 'limite@tienda.com', [Role.GERENTE]);

    for (let attempt = 0; attempt < 5; attempt++) {
      await login('limite@tienda.com', 'mala').expect(401);
    }

    await login('limite@tienda.com', 'mala').expect(429);
  });

  it('cada guard cuenta solo su throttler: el límite del personal no gasta el de las clientas', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await login('compartido@tienda.com', 'mala').expect(401);
    }
    await login('compartido@tienda.com', 'mala').expect(429);

    // Mismo correo en la entrada de clientas: su cupo es otro (no hay cuenta, así que 401 y no 429).
    await request(app.getHttpServer())
      .post('/customer/auth/login')
      .send({ email: 'compartido@tienda.com', password: 'mala-mala' })
      .expect(401);
  });
});

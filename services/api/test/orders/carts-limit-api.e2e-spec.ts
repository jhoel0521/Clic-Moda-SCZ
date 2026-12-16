import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { Role } from '../../src/identity/domain/value-objects/role.vo.js';
import { seedTokens, startApp } from '../support/http.js';
import { seedStaff, STAFF_PASSWORD } from '../support/identity.js';
import { stockedVariant } from '../support/work.js';

// Una app por configuración (D9): el almacén de límites es de cada app.
async function appWith(limit: string): Promise<INestApplication<App>> {
  const app = await startApp({ env: { CART_ISSUE_LIMIT: limit } });
  await seedTokens(app);
  return app;
}

const issueFrom = (app: INestApplication<App>, ip: string, variantId: string) =>
  request(app.getHttpServer())
    .post('/public/carts')
    .set('X-Forwarded-For', ip)
    .send({ lines: [{ variantId, units: 1 }] });

const login = (app: INestApplication<App>, email: string, password: string) =>
  request(app.getHttpServer()).post('/auth/login').send({ email, password });

const cartCount = async (app: INestApplication<App>): Promise<number> =>
  (await app.get(DataSource).query('SELECT count(*)::int AS n FROM carts'))[0].n;

async function failLogins(app: INestApplication<App>, email: string, times: number) {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < times; attempt++) {
    statuses.push((await login(app, email, 'mala')).status);
  }
  return statuses;
}

function limitReachedCases(): void {
  let app: INestApplication<App>;
  beforeAll(async () => {
    app = await appWith('2');
  });
  afterAll(async () => {
    await app.close();
  });

  it('CC «Limit reached»: la tercera de la misma IP recibe 429 sin carrito y otra IP emite', async () => {
    const variantId = await stockedVariant(app, 5);
    await issueFrom(app, '203.0.113.7', variantId).expect(201);
    await issueFrom(app, '203.0.113.7', variantId).expect(201);

    await issueFrom(app, '203.0.113.7', variantId).expect(429);

    expect(await cartCount(app)).toBe(2);
    await issueFrom(app, '203.0.113.8', variantId).expect(201);
    expect(await cartCount(app)).toBe(3);
  });

  it('CC «Login does not use the cart quota»: 5 inicios fallidos y después 2 carritos con 201', async () => {
    const variantId = await stockedVariant(app, 5);
    await seedStaff(app, 'cuota@tienda.com', [Role.GERENTE]);

    expect(await failLogins(app, 'cuota@tienda.com', 5)).toEqual([401, 401, 401, 401, 401]);

    await issueFrom(app, '203.0.113.20', variantId).expect(201);
    await issueFrom(app, '203.0.113.20', variantId).expect(201);
  });
}

function sharedProxyCases(): void {
  let app: INestApplication<App>;
  beforeAll(async () => {
    app = await appWith('1');
  });
  afterAll(async () => {
    await app.close();
  });

  it('CC «Client IP behind the shop server»: A, B y otra vez A dan 201, 201 y 429', async () => {
    const variantId = await stockedVariant(app, 5);

    await issueFrom(app, '198.51.100.1', variantId).expect(201);
    await issueFrom(app, '198.51.100.2', variantId).expect(201);

    await issueFrom(app, '198.51.100.1', variantId).expect(429);
  });

  it('CC «Login limit unchanged»: agotada la emisión, el sexto inicio fallido da 429 y otro correo entra', async () => {
    const variantId = await stockedVariant(app, 5);
    await seedStaff(app, 'mismo@tienda.com', [Role.GERENTE]);
    await seedStaff(app, 'otro@tienda.com', [Role.GERENTE]);
    await issueFrom(app, '198.51.100.9', variantId).expect(201);
    await issueFrom(app, '198.51.100.9', variantId).expect(429);

    expect(await failLogins(app, 'mismo@tienda.com', 5)).toEqual([401, 401, 401, 401, 401]);

    await login(app, 'mismo@tienda.com', 'mala').expect(429);
    await login(app, 'otro@tienda.com', STAFF_PASSWORD).expect(200);
  });
}

describe('POST /public/carts: límite por IP, con la cuota de cada app', () => {
  describe('con CART_ISSUE_LIMIT 2', limitReachedCases);
  describe('con CART_ISSUE_LIMIT 1', sharedProxyCases);
});

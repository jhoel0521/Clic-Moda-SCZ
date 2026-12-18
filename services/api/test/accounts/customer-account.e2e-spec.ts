import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import {
  CUSTOMER_PASSWORD,
  customerCookie,
  loginCustomer,
  OPEN_CUSTOMER_LIMITS,
  signUpCustomer,
} from '../support/accounts.js';
import { startApp } from '../support/http.js';
import { truncateAccounts } from './accounts-sql.js';

const PROFILE = { name: 'Ana', phone: '+59171234567' };
const NEW_PASSWORD = 'nueva-clave-123';
const DAY_MS = 86_400_000;
const YEAR_MS = 365 * DAY_MS;

interface World {
  app: INestApplication<App>;
  db: DataSource;
  clock: FakeClock;
}

function useWorld(): World {
  const world = { clock: new FakeClock() } as World;
  beforeAll(async () => {
    const overrides = [{ token: CLOCK, useValue: world.clock }];
    world.app = await startApp({ env: OPEN_CUSTOMER_LIMITS, overrides });
    world.db = world.app.get(DataSource);
  });
  beforeEach(async () => {
    await truncateAccounts(world.db);
  });
  afterAll(async () => {
    await world.app.close();
  });
  return world;
}

const me = (app: INestApplication<App>, cookie?: string): request.Test => {
  const req = request(app.getHttpServer()).get('/customer/me');
  return cookie ? req.set('Cookie', cookie) : req;
};

const patchMe = (app: INestApplication<App>, cookie: string, body: object): request.Test =>
  request(app.getHttpServer()).patch('/customer/me').set('Cookie', cookie).send(body);

const putPassword = (app: INestApplication<App>, cookie: string, body: object): request.Test =>
  request(app.getHttpServer()).put('/customer/me/password').set('Cookie', cookie).send(body);

const fieldsOf = (res: request.Response): string[] =>
  res.body.issues.map((issue: { field: string }) => issue.field).sort();

function profileCases(world: World): void {
  // CA «Complete the profile»
  it('guarda nombre y WhatsApp: 200, perfil completo y número sin validar', async () => {
    const { cookie } = await signUpCustomer(world.app);

    const res = await patchMe(world.app, cookie, PROFILE).expect(200);

    expect(res.body).toMatchObject({ ...PROFILE, profileComplete: true, phoneValidated: false });
    expect(res.headers['cache-control']).toBe('no-store');
    expect((await me(world.app, cookie).expect(200)).body).toEqual(res.body);
  });

  // CA «Invalid profile data»
  it('un nombre vacío y un WhatsApp sin país dan 422 en los dos y no cambian nada', async () => {
    const { cookie } = await signUpCustomer(world.app);

    const res = await patchMe(world.app, cookie, { name: '', phone: '71234567' }).expect(422);

    expect(fieldsOf(res)).toEqual(['name', 'phone']);
    expect((await me(world.app, cookie).expect(200)).body).toMatchObject({
      ...{ name: null, phone: null, profileComplete: false },
    });
  });
}

function profileSharedCases(world: World): void {
  // CA «Same WhatsApp in two accounts»
  it('dos cuentas pueden guardar el mismo WhatsApp sin validar', async () => {
    const [first, second] = [await signUpCustomer(world.app), await signUpCustomer(world.app)];

    await patchMe(world.app, first.cookie, PROFILE).expect(200);
    await patchMe(world.app, second.cookie, PROFILE).expect(200);

    const rows = await world.db.query('SELECT id FROM customer_accounts WHERE phone = $1', [
      PROFILE.phone,
    ]);
    expect(rows).toHaveLength(2);
  });
}

function passwordCases(world: World): void {
  // CA «Change with the current password»
  it('cambia la contraseña: otra cookie, y las viejas de los dos navegadores ya no valen', async () => {
    const mine = await signUpCustomer(world.app, { email: 'ana@correo.bo' });
    const other = await loginCustomer(world.app, 'ana@correo.bo');

    const body = { currentPassword: CUSTOMER_PASSWORD, newPassword: NEW_PASSWORD };
    const res = await putPassword(world.app, mine.cookie, body).expect(200);
    const fresh = customerCookie(res);

    expect(fresh).not.toBe(mine.cookie);
    await me(world.app, mine.cookie).expect(401);
    await me(world.app, other.cookie).expect(401);
    await me(world.app, fresh).expect(200);
    await loginCustomer(world.app, 'ana@correo.bo', NEW_PASSWORD);
  });

  // CA «Wrong current password»
  it('una contraseña actual errada da 422 en `currentPassword` y nada cambia', async () => {
    const { cookie } = await signUpCustomer(world.app, { email: 'ana@correo.bo' });

    const body = { currentPassword: 'no-es-esta-1', newPassword: NEW_PASSWORD };
    const res = await putPassword(world.app, cookie, body).expect(422);

    expect(res.body.issues).toEqual([
      { field: 'currentPassword', message: 'La contraseña actual no coincide' },
    ]);
    await loginCustomer(world.app, 'ana@correo.bo', CUSTOMER_PASSWORD);
  });
}

function passwordGoogleCases(world: World): void {
  // CA «Account without a password»
  it('una cuenta de Google recibe 422 en `currentPassword` con su mensaje', async () => {
    const { account, cookie } = await signUpCustomer(world.app);
    await world.db.query(
      "UPDATE customer_accounts SET password_hash = NULL, google_subject = 'sub-ana' WHERE id = $1",
      [account.id]
    );

    const body = { currentPassword: CUSTOMER_PASSWORD, newPassword: NEW_PASSWORD };
    const res = await putPassword(world.app, cookie, body).expect(422);

    expect(res.body.issues).toEqual([
      {
        field: 'currentPassword',
        message: 'Tu cuenta entra con Google y no tiene contraseña',
      },
    ]);
  });
}

function sessionCases(world: World): void {
  // CA «Sign out»
  it('la cookie copiada antes de salir da 401 después', async () => {
    const { cookie } = await signUpCustomer(world.app);
    await me(world.app, cookie).expect(200);

    await request(world.app.getHttpServer())
      .post('/customer/auth/logout')
      .set('Cookie', cookie)
      .expect(204);

    await me(world.app, cookie).expect(401);
  });
}

function idleCases(world: World): void {
  // CA «Expired session»
  it('justo a los 365 días sin uso la sesión da 401; un minuto antes, aún vale', async () => {
    const waiting = await signUpCustomer(world.app);
    const used = await signUpCustomer(world.app);
    world.clock.advance(YEAR_MS - 60_000);
    await me(world.app, used.cookie).expect(200);

    world.clock.advance(60_000);

    await me(world.app, waiting.cookie).expect(401);
    await me(world.app, used.cookie).expect(200);
  });

  // CA «Used for years»
  it('usarla cada 300 días durante más de 3 años la mantiene abierta', async () => {
    const { cookie } = await signUpCustomer(world.app);

    for (let visit = 0; visit < 4; visit++) {
      world.clock.advance(300 * DAY_MS);
      await me(world.app, cookie).expect(200);
    }
  });
}

function unknownCookieCases(world: World): void {
  // CA «Unknown cookie»
  it('una cookie inventada da 401, y sin cookie también', async () => {
    await me(world.app, `clic_customer_sid=${'a'.repeat(43)}`).expect(401);
    await me(world.app).expect(401);
  });
}

describe('mi cuenta', () => {
  const world = useWorld();
  profileCases(world);
  profileSharedCases(world);
  passwordCases(world);
  passwordGoogleCases(world);
  sessionCases(world);
  idleCases(world);
  unknownCookieCases(world);
});

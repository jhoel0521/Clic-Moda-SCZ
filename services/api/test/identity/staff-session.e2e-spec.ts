import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AssignRolesCommand } from '../../src/identity/application/dtos/assign-roles.dto.js';
import { AssignRolesUseCase } from '../../src/identity/application/use-cases/assign-roles.use-case.js';
import {
  ResetPasswordCommand,
  ResetPasswordUseCase,
} from '../../src/identity/application/use-cases/reset-password.use-case.js';
import { STAFF_SESSION_IDLE_MS } from '../../src/identity/domain/entities/staff-session.entity.js';
import { Role } from '../../src/identity/domain/value-objects/role.vo.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { startApp } from '../support/http.js';
import { resetDatabase, seedStaff, STAFF_PASSWORD } from '../support/identity.js';

const DAY_MS = 86_400_000;
const NEW_PASSWORD = 'otra-clave-larga-123';

const clock = new FakeClock();
let app: INestApplication<App>;

const start = (): Promise<INestApplication<App>> =>
  startApp({ overrides: [{ token: CLOCK, useValue: clock }] });

beforeAll(async () => {
  app = await start();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(app);
});

const post = (path: string, key?: string, target: INestApplication<App> = app): request.Test => {
  const call = request(target.getHttpServer()).post(path);
  return key ? call.set('Authorization', `Bearer ${key}`) : call;
};

const me = (key: string, target: INestApplication<App> = app): request.Test =>
  request(target.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${key}`);

async function enter(email: string, password = STAFF_PASSWORD): Promise<string> {
  const res = await post('/auth/login').send({ email, password }).expect(200);
  return res.body.accessToken;
}

function durationCases(): void {
  it('SA «Used for months»: usada cada 80 días sigue abierta pasado un año', async () => {
    await seedStaff(app, 'meses@tienda.com', [Role.ATENCION]);
    const key = await enter('meses@tienda.com');
    for (let visit = 0; visit < 5; visit++) {
      clock.advance(80 * DAY_MS);
      await me(key).expect(200);
    }
  });

  it('SA «Unused for 90 days»: justo antes sigue dentro y a los 90 días da 401', async () => {
    await seedStaff(app, 'sinuso@tienda.com', [Role.ATENCION]);
    const [before, exact] = [await enter('sinuso@tienda.com'), await enter('sinuso@tienda.com')];
    clock.advance(STAFF_SESSION_IDLE_MS - 1);
    await me(before).expect(200);
    clock.advance(1);

    await me(exact).expect(401);
  });
}

function restartCase(): void {
  it('SA «API restarted»: tras cerrar y abrir otra aplicación con la misma base, la clave sirve', async () => {
    await seedStaff(app, 'reinicio@tienda.com', [Role.ATENCION]);
    const key = await enter('reinicio@tienda.com');
    await app.close();
    app = await start();

    await me(key).expect(200);
  });
}

function signOutCases(): void {
  it('SA «Key used after signing out»: la clave de una sesión cerrada da 401', async () => {
    await seedStaff(app, 'salir@tienda.com', [Role.ATENCION]);
    const key = await enter('salir@tienda.com');
    await post('/auth/logout', key).expect(204);

    await me(key).expect(401);
  });

  it('SA «Another device stays signed in»: salir de uno deja abierto el otro', async () => {
    await seedStaff(app, 'dos@tienda.com', [Role.ATENCION]);
    const [phone, computer] = [await enter('dos@tienda.com'), await enter('dos@tienda.com')];
    await post('/auth/logout', phone).expect(204);

    await me(phone).expect(401);
    await me(computer).expect(200);
  });
}

function everywhereCases(): void {
  it('SA «Lost phone»: salir de todos cierra los dos dispositivos, también el que lo pide', async () => {
    await seedStaff(app, 'perdido@tienda.com', [Role.ATENCION]);
    const [phone, computer] = [
      await enter('perdido@tienda.com'),
      await enter('perdido@tienda.com'),
    ];
    await post('/auth/logout/all', computer).expect(204);

    await me(phone).expect(401);
    await me(computer).expect(401);
  });

  it('SA «Other people unaffected»: la sesión de otra persona sigue abierta', async () => {
    await seedStaff(app, 'ana@tienda.com', [Role.ATENCION]);
    await seedStaff(app, 'beto@tienda.com', [Role.DESPACHO]);
    const [ana, beto] = [await enter('ana@tienda.com'), await enter('beto@tienda.com')];
    await post('/auth/logout/all', ana).expect(204);

    await me(ana).expect(401);
    await me(beto).expect(200);
  });

  it('las dos rutas de salida piden una sesión: sin ella, 401', async () => {
    await post('/auth/logout').expect(401);
    await post('/auth/logout/all').expect(401);
  });
}

function passwordCase(): void {
  it('SA «Password changed»: las sesiones se cierran y solo entra la contraseña nueva', async () => {
    await seedStaff(app, 'clave@tienda.com', [Role.ATENCION]);
    const [phone, computer] = [await enter('clave@tienda.com'), await enter('clave@tienda.com')];
    await app
      .get(ResetPasswordUseCase)
      .execute(new ResetPasswordCommand('clave@tienda.com', NEW_PASSWORD));

    await me(phone).expect(401);
    await me(computer).expect(401);
    await post('/auth/login')
      .send({ email: 'clave@tienda.com', password: STAFF_PASSWORD })
      .expect(401);
    await me(await enter('clave@tienda.com', NEW_PASSWORD)).expect(200);
  });
}

const assign = (id: string, roles: string[]): Promise<unknown> =>
  app.get(AssignRolesUseCase).execute(new AssignRolesCommand(id, roles, 'prueba'));

function rolesCases(): void {
  it('SA «Roles removed and given back»: la clave de antes no vuelve a servir', async () => {
    const ana = await seedStaff(app, 'roles@tienda.com', [Role.ATENCION]);
    const key = await enter('roles@tienda.com');
    await assign(ana.id.value, []);
    await me(key).expect(401);
    await assign(ana.id.value, ['ATENCION']);

    await me(key).expect(401);
    await me(await enter('roles@tienda.com')).expect(200);
  });

  it('SA «One role changed for another»: la sesión sigue abierta con el rol nuevo', async () => {
    const ana = await seedStaff(app, 'cambio@tienda.com', [Role.ATENCION]);
    const key = await enter('cambio@tienda.com');
    await assign(ana.id.value, ['DESPACHO']);

    const res = await me(key).expect(200);
    expect(res.body.roles).toEqual(['DESPACHO']);
  });
}

describe('La sesión del personal: duración', durationCases);
describe('La sesión del personal: reinicio de la API', restartCase);
describe('La sesión del personal: salir', signOutCases);
describe('La sesión del personal: salir de todos', everywhereCases);
describe('La sesión del personal: cambio de contraseña', passwordCase);
describe('La sesión del personal: cambio de roles', rolesCases);

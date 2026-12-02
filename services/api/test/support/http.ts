import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { Role } from '../../src/identity/domain/value-objects/role.vo.js';
import { envSchema } from '../../src/shared/infrastructure/config/env.schema.js';
import { configureHttp } from '../../src/shared/infrastructure/http/configure-http.js';
import { reseedMovementTypes, retryOnDeadlock } from './db.js';
import { registerSubscribersAgain } from './events.js';
import { resetDatabase, seedStaff, STAFF_PASSWORD } from './identity.js';

export interface StaffTokens {
  gerente: string;
  despacho: string;
  atencion: string;
}

export interface StartAppOptions {
  env?: Record<string, string>;
  overrides?: { token: unknown; useValue: unknown }[];
  beforeInit?: (app: INestApplication<App>) => void | Promise<void>;
}

// Compila e inicia la app sin pasar por main.ts. `env` reemplaza ConfigService con el entorno de la
// prueba más esos valores; `overrides` sustituye proveedores; `beforeInit` corre antes de `app.init()`.
export async function startApp(options: StartAppOptions = {}): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.env) {
    const config = new ConfigService(envSchema.parse({ ...process.env, ...options.env }));
    builder.overrideProvider(ConfigService).useValue(config);
  }
  for (const { token, useValue } of options.overrides ?? []) {
    builder.overrideProvider(token).useValue(useValue);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureHttp(app as unknown as NestExpressApplication, app.get(ConfigService));
  await options.beforeInit?.(app);
  await app.init();
  return app;
}

async function login(app: INestApplication<App>, email: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password: STAFF_PASSWORD })
    .expect(200);
  return res.body.accessToken;
}

// Limpia la base y crea un usuario por rol (Gerente, Despacho y Atención) con su token de acceso.
export async function seedTokens(app: INestApplication<App>): Promise<StaffTokens> {
  await resetDatabase(app);
  const roles = { gerente: Role.GERENTE, despacho: Role.DESPACHO, atencion: Role.ATENCION };
  const tokens: Partial<StaffTokens> = {};
  for (const [key, role] of Object.entries(roles)) {
    await seedStaff(app, `${key}@tienda.com`, [role]);
    tokens[key as keyof StaffTokens] = await login(app, `${key}@tienda.com`);
  }
  return tokens as StaffTokens;
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

// Llamada HTTP con token opcional y cuerpo opcional.
export function call(
  app: INestApplication<App>,
  method: Method,
  path: string,
  token?: string,
  body?: object
): request.Test {
  const req = request(app.getHttpServer())[method](path);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return body ? req.send(body) : req;
}

const CATALOG_TABLES = [
  'domain_events', // los eventos y sus entregas (CASCADE) también son del inventario
  'event_subscribers',
  'stock_movements',
  'stock_commands',
  'stock_levels',
  'product_variants',
  'products',
  'categories',
  'orders', // order_lines y stock_reservations caen solas por sus FK
  'carts', // sin FK: sin nombrarla sobrevive al CASCADE
  'customers', // no referencia a ninguna tabla listada: sin nombrarla sobrevive al CASCADE
];

// Vacía solo las tablas de catálogo e inventario (conserva usuarios y sesiones: iniciar sesión en
// cada caso agotaría el límite de intentos de acceso). Se niega a actuar fuera de una base de pruebas.
export async function resetCatalog(app: INestApplication<App>): Promise<void> {
  const dataSource = app.get(DataSource);
  const [row] = await dataSource.query('select current_database() as db');
  if (!String(row.db).endsWith('_test'))
    throw new Error('Se niega a limpiar una base que no es de pruebas');
  const tables = CATALOG_TABLES.map((table) => `"${table}"`).join(', ');
  await retryOnDeadlock(() => dataSource.query(`TRUNCATE ${tables} CASCADE`));
  await retryOnDeadlock(() => dataSource.query('TRUNCATE "movement_types" CASCADE'));
  await reseedMovementTypes(dataSource);
  await registerSubscribersAgain(app);
}

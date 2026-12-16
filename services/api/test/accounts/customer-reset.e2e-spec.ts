import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import {
  CUSTOMER_PASSWORD,
  loginCustomer,
  OPEN_CUSTOMER_LIMITS,
  saveProfile,
  signUpCustomer,
  type SignedUpCustomer,
} from '../support/accounts.js';
import { seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { truncateAccounts } from './accounts-sql.js';

const SHOP = 'https://tienda.example.bo';
const NEW_PASSWORD = 'nueva-clave-123';
const GONE_MESSAGE = 'El enlace venció o ya se usó. Pídenos otro por WhatsApp';

let app: INestApplication<App>;
let db: DataSource;
let tokens: StaffTokens;
let sequence = 0;

beforeAll(async () => {
  app = await startApp({ env: { ...OPEN_CUSTOMER_LIMITS, SHOP_PUBLIC_URL: SHOP } });
  db = app.get(DataSource);
  tokens = await seedTokens(app);
});

beforeEach(async () => {
  await truncateAccounts(db);
});

afterAll(async () => {
  await app.close();
});

// Una cuenta con contraseña y WhatsApp (sin validar), con un correo nuevo en cada llamada.
async function accountWithPhone(): Promise<SignedUpCustomer> {
  const email = `reset-${String(++sequence)}@correo.bo`;
  const customer = await signUpCustomer(app, { email });
  await saveProfile(app, customer.cookie, { name: 'Ana', phone: '+59171234567' });
  return customer;
}

const createLink = (token: string, id: string): request.Test =>
  request(app.getHttpServer())
    .post(`/customer-accounts/${id}/reset-links`)
    .set('Authorization', `Bearer ${token}`);

const useLink = (token: string, password: string): request.Test =>
  request(app.getHttpServer()).post('/customer/auth/reset').send({ token, password });

const tokenOf = (res: request.Response): string =>
  new URL(res.body.url as string).searchParams.get('t') as string;

const resets = (): Promise<Record<string, unknown>[]> =>
  db.query('SELECT * FROM customer_password_resets');

function createCases(): void {
  // PR «Link created»
  it('crea el enlace: 201, la dirección de la tienda, 60 minutos y no-store', async () => {
    const { account } = await accountWithPhone();

    const res = await createLink(tokens.atencion, account.id).expect(201);

    expect(res.body.url).toMatch(new RegExp(`^${SHOP}/cuenta/nueva-clave\\?t=[\\w-]{43}$`));
    expect(res.body).toMatchObject({ email: account.email, name: 'Ana', phone: '+59171234567' });
    const minutes = (Date.parse(res.body.expiresAt as string) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(59);
    expect(minutes).toBeLessThanOrEqual(60);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  // PR «A new link voids the previous one»
  it('un segundo enlace deja sin efecto al primero', async () => {
    const { account } = await accountWithPhone();
    const first = tokenOf(await createLink(tokens.gerente, account.id).expect(201));
    const second = tokenOf(await createLink(tokens.gerente, account.id).expect(201));

    await useLink(first, NEW_PASSWORD).expect(404);
    await useLink(second, NEW_PASSWORD).expect(204);
  });

  // PR «Dispatch cannot create links»
  it('Despacho recibe 403 y no se crea nada', async () => {
    const { account } = await accountWithPhone();

    await createLink(tokens.despacho, account.id).expect(403);

    expect(await resets()).toHaveLength(0);
  });
}

function refusalCases(): void {
  // PR «Account without WhatsApp for the link»
  it('una cuenta sin WhatsApp da 409 ACCOUNT_WITHOUT_PHONE y no crea nada', async () => {
    const { account } = await signUpCustomer(app);

    const res = await createLink(tokens.atencion, account.id).expect(409);

    expect(res.body.error).toBe('ACCOUNT_WITHOUT_PHONE');
    expect(await resets()).toHaveLength(0);
  });

  // PR «Unknown account»
  it('un id que no es de ninguna cuenta da 404 ACCOUNT_NOT_FOUND, y uno mal escrito 400', async () => {
    const res = await createLink(tokens.atencion, randomUUID()).expect(404);

    expect(res.body.error).toBe('ACCOUNT_NOT_FOUND');
    await createLink(tokens.atencion, 'no-es-un-uuid').expect(400);
  });

  it('la tabla guarda el hash, quién lo creó y el vencimiento, y ningún token en claro', async () => {
    const { account } = await accountWithPhone();
    const res = await createLink(tokens.atencion, account.id).expect(201);
    const [staff]: { id: string }[] = await db.query(
      "SELECT id FROM users WHERE email = 'atencion@tienda.com'"
    );

    const [row] = await resets();

    expect(row).toMatchObject({ account_id: account.id, created_by: staff?.id, used_at: null });
    expect(JSON.stringify(row)).not.toContain(tokenOf(res));
    expect(row?.['token_hash']).toMatch(/^[0-9a-f]{64}$/);
  });
}

function useCases(): void {
  // PR «Link used»
  it('con un enlace vigente entra con la contraseña nueva y la sesión vieja ya no vale', async () => {
    const mine = await accountWithPhone();
    const token = tokenOf(await createLink(tokens.atencion, mine.account.id).expect(201));

    await useLink(token, NEW_PASSWORD).expect(204);

    await loginCustomer(app, mine.account.email, NEW_PASSWORD);
    await request(app.getHttpServer()).get('/customer/me').set('Cookie', mine.cookie).expect(401);
    await request(app.getHttpServer())
      .post('/customer/auth/login')
      .send({ email: mine.account.email, password: CUSTOMER_PASSWORD })
      .expect(401);
  });

  // PR «Google account gets a password»
  it('una cuenta de Google consigue su contraseña y conserva Google', async () => {
    const mine = await accountWithPhone();
    await db.query(
      "UPDATE customer_accounts SET password_hash = NULL, google_subject = 'sub-ana' WHERE id = $1",
      [mine.account.id]
    );
    const token = tokenOf(await createLink(tokens.atencion, mine.account.id).expect(201));

    await useLink(token, NEW_PASSWORD).expect(204);

    const entered = await loginCustomer(app, mine.account.email, NEW_PASSWORD);
    expect(entered.account).toMatchObject({ hasPassword: true, hasGoogle: true });
  });
}

function spentCases(): void {
  // PR «Link already used»
  it('usar otra vez el mismo enlace da 404 con su mensaje', async () => {
    const { account } = await accountWithPhone();
    const token = tokenOf(await createLink(tokens.atencion, account.id).expect(201));
    await useLink(token, NEW_PASSWORD).expect(204);

    const res = await useLink(token, 'otra-clave-456').expect(404);

    expect(res.body).toMatchObject({ error: 'RESET_LINK_INVALID', message: GONE_MESSAGE });
  });

  // PR «Short password keeps the link»
  it('una contraseña corta da 422 en `password` y el enlace todavía sirve', async () => {
    const { account } = await accountWithPhone();
    const token = tokenOf(await createLink(tokens.atencion, account.id).expect(201));

    const res = await useLink(token, '1234567').expect(422);

    expect(res.body.issues.map((issue: { field: string }) => issue.field)).toEqual(['password']);
    await useLink(token, NEW_PASSWORD).expect(204);
  });

  // PR «Two uses at once»
  it('dos usos a la vez: uno cambia la contraseña y el otro recibe 404', async () => {
    const { account } = await accountWithPhone();
    const token = tokenOf(await createLink(tokens.atencion, account.id).expect(201));

    const calls = [useLink(token, 'primera-clave-1'), useLink(token, 'segunda-clave-2')];
    const statuses = (await Promise.all(calls)).map((res) => res.status).sort((a, b) => a - b);

    expect(statuses).toEqual([204, 404]);
  });
}

describe('enlace de contraseña', () => {
  createCases();
  refusalCases();
  useCases();
  spentCases();
});

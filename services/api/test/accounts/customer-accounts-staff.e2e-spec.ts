import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { seedAccountOrder } from '../orders/orders-sql.js';
import {
  OPEN_CUSTOMER_LIMITS,
  saveProfile,
  signUpCustomer,
  type SignedUpCustomer,
} from '../support/accounts.js';
import { call, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { insertListedProduct, truncateAccounts } from './accounts-sql.js';

const PHONE = '+59171234567';
// 12:00 en Bolivia (16:00 UTC): «hoy» es el 10 de diciembre.
const clock = new FakeClock(new Date('2026-12-10T16:00:00Z'));

let app: INestApplication<App>;
let db: DataSource;
let tokens: StaffTokens;
let sequence = 0;

beforeAll(async () => {
  const overrides = [{ token: CLOCK, useValue: clock }];
  app = await startApp({ env: OPEN_CUSTOMER_LIMITS, overrides });
  db = app.get(DataSource);
  tokens = await seedTokens(app);
});

beforeEach(async () => {
  await truncateAccounts(db);
});

afterAll(async () => {
  await app.close();
});

// Una cuenta con WhatsApp (sin validar) y un correo nuevo en cada llamada.
async function accountWith(phone: string = PHONE, email?: string): Promise<SignedUpCustomer> {
  const customer = await signUpCustomer(app, {
    email: email ?? `staff-${String(++sequence)}@correo.bo`,
  });
  await saveProfile(app, customer.cookie, { name: 'Ana', phone });
  return customer;
}

const validate = (token: string, id: string): request.Test =>
  call(app, 'post', `/customer-accounts/${id}/whatsapp-validation`, token);

const search = (token: string, q: string): request.Test =>
  call(app, 'get', `/customer-accounts?${new URLSearchParams({ q }).toString()}`, token);

const staffId = async (email: string): Promise<string> =>
  ((await db.query('SELECT id FROM users WHERE email = $1', [email])) as { id: string }[])[0]
    ?.id as string;

function searchCases(): void {
  // CA «Search by email»
  it('Atención busca `Ana@Correo.bo` y recibe la cuenta, sin hash ni sesiones', async () => {
    const { account } = await accountWith(PHONE, 'ana@correo.bo');

    const res = await search(tokens.atencion, 'Ana@Correo.bo').expect(200);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      id: account.id,
      email: 'ana@correo.bo',
      phone: PHONE,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|session|token/i);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  // CA «Search by WhatsApp with two accounts»
  it('buscar un WhatsApp sin validar en dos cuentas trae las dos', async () => {
    await accountWith();
    await accountWith();

    const res = await search(tokens.atencion, PHONE).expect(200);

    expect(res.body.items).toHaveLength(2);
  });

  it('`q` de menos de 3 caracteres da 422 en `q`, y Despacho 403', async () => {
    const res = await search(tokens.atencion, 'ab').expect(422);

    expect(res.body.issues.map((issue: { field: string }) => issue.field)).toEqual(['q']);
    await search(tokens.despacho, 'ana@correo.bo').expect(403);
  });
}

// Una cuenta creada en el instante dado, directo en la tabla.
async function insertAccountAt(createdAt: Date): Promise<void> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO customer_accounts (id, email, created_at, updated_at) VALUES ($1, $2, $3, $3)`,
    [id, `volumen-${id}@correo.bo`, createdAt]
  );
}

const DAY = 86_400_000;

function volumeCases(): void {
  // CA «Account volume»
  it('hoy 3 y en los 6 días anteriores otras 4: `today` 3 y `last7Days` 7', async () => {
    const noon = new Date('2026-12-10T16:00:00Z').getTime();
    for (let index = 0; index < 3; index++) await insertAccountAt(new Date(noon - index * 60_000));
    for (const back of [1, 2, 3, 6]) await insertAccountAt(new Date(noon - back * DAY));
    await insertAccountAt(new Date(noon - 8 * DAY));

    const res = await search(tokens.gerente, 'nadie@correo.bo').expect(200);

    expect(res.body.newAccounts).toEqual({ today: 3, last7Days: 7 });
    expect(res.body.items).toEqual([]);
  });
}

function validateCases(): void {
  // CA «Validate a WhatsApp»
  it('Atención valida el número: 200 con fecha y autor, y la cuenta lo muestra validado', async () => {
    const { account } = await accountWith();

    const res = await validate(tokens.atencion, account.id).expect(200);

    expect(res.body).toMatchObject({
      linkedOrders: 0,
      account: { id: account.id, phoneValidated: true },
    });
    expect(res.body.account.phoneValidatedAt).toEqual(expect.any(String));
    const [row] = await db.query('SELECT phone_validated_by FROM customer_accounts WHERE id = $1', [
      account.id,
    ]);
    expect(row.phone_validated_by).toBe(await staffId('atencion@tienda.com'));
  });
}

function validateConflictCases(): void {
  // CA «Number validated in another account»
  it('un número ya validado en otra cuenta da 409 con su correo y nada cambia', async () => {
    const first = await accountWith(PHONE, 'luz@gmail.com');
    const second = await accountWith();
    await validate(tokens.atencion, first.account.id).expect(200);

    const res = await validate(tokens.atencion, second.account.id).expect(409);

    expect(res.body.error).toBe('PHONE_ALREADY_VALIDATED');
    expect(res.body.message).toContain('luz@gmail.com');
    const rows = await db.query('SELECT phone_validated_at FROM customer_accounts WHERE id = $1', [
      second.account.id,
    ]);
    expect(rows[0].phone_validated_at).toBeNull();
  });
}

function validateRefusalCases(): void {
  // CA «Account without WhatsApp»
  it('una cuenta sin WhatsApp da 409 ACCOUNT_WITHOUT_PHONE', async () => {
    const { account } = await signUpCustomer(app);

    const res = await validate(tokens.atencion, account.id).expect(409);

    expect(res.body.error).toBe('ACCOUNT_WITHOUT_PHONE');
  });

  // CA «Dispatch cannot validate»
  it('Despacho recibe 403 y nada cambia', async () => {
    const { account } = await accountWith();

    await validate(tokens.despacho, account.id).expect(403);

    const rows = await db.query('SELECT phone_validated_at FROM customer_accounts');
    expect(rows[0].phone_validated_at).toBeNull();
  });

  it('una cuenta que no existe da 404 y un id mal escrito 400', async () => {
    const res = await validate(tokens.atencion, randomUUID()).expect(404);

    expect(res.body.error).toBe('ACCOUNT_NOT_FOUND');
    await validate(tokens.atencion, 'no-es-un-uuid').expect(400);
  });
}

// Dos pedidos WEB sin cuenta de ese número (más antiguos que la validación).
async function seedNumberOrders(): Promise<string[]> {
  const ids: string[] = [];
  for (const back of [2, 1]) {
    const createdAt = new Date(Date.now() - back * DAY);
    const seeded = { accountId: null, status: 'PAID' as const, phone: PHONE, createdAt };
    ids.push((await seedAccountOrder(db, seeded)).id);
  }
  return ids;
}

function ordersCases(): void {
  // OH «Orders of the validated number»
  it('validar el número trae sus dos pedidos WEB sin cuenta y salen en su historial', async () => {
    const mine = await accountWith();
    const ids = await seedNumberOrders();

    const res = await validate(tokens.atencion, mine.account.id).expect(200);

    expect(res.body.linkedOrders).toBe(2);
    const listed = await request(app.getHttpServer())
      .get('/customer/orders')
      .set('Cookie', mine.cookie);
    expect(listed.body.items.map((item: { id: string }) => item.id).sort()).toEqual(
      [...ids].sort()
    );
  });
}

// El `account_id` de cada pedido, por id.
async function accountIdsOf(ids: string[]): Promise<Map<string, string | null>> {
  const rows: { id: string; account_id: string | null }[] = await db.query(
    'SELECT id, account_id FROM orders WHERE id = ANY($1)',
    [ids]
  );
  return new Map(rows.map((row) => [row.id, row.account_id]));
}

function ordersKeptCases(): void {
  // OH «Orders of another account stay»
  it('un pedido de otra cuenta y uno STAFF de ese número no se mueven', async () => {
    const mine = await accountWith();
    const other = await accountWith('+59179999999');
    const owned = await seedAccountOrder(db, {
      accountId: other.account.id,
      status: 'PAID',
      phone: PHONE,
    });
    const staff = await seedAccountOrder(db, {
      accountId: null,
      status: 'PAID',
      phone: PHONE,
      source: 'STAFF',
    });

    const res = await validate(tokens.atencion, mine.account.id).expect(200);

    expect(res.body.linkedOrders).toBe(0);
    const byId = await accountIdsOf([owned.id, staff.id]);
    expect(byId.get(owned.id)).toBe(other.account.id);
    expect(byId.get(staff.id)).toBeNull();
  });
}

// Lo que cuelga de la cuenta: una sesión, un producto en su lista, su carrito y un pedido.
async function seedAccountBelongings(mine: SignedUpCustomer): Promise<string> {
  await insertListedProduct(db, { slug: 'sandalia-mia' });
  await request(app.getHttpServer())
    .put('/customer/wishlist/sandalia-mia')
    .set('Cookie', mine.cookie)
    .expect(200);
  await request(app.getHttpServer())
    .put('/customer/cart')
    .set('Cookie', mine.cookie)
    .send({ lines: [{ slug: 'sandalia-mia', sku: 'SKU-sandalia-mia', units: 1 }] })
    .expect(200);
  return (await seedAccountOrder(db, { accountId: mine.account.id, status: 'PAID' })).id;
}

function deleteCases(): void {
  // CA «Delete an account»
  it('el Gerente borra la cuenta: 204, la sesión ya no vale y el pedido queda sin cuenta', async () => {
    const mine = await accountWith();
    const orderId = await seedAccountBelongings(mine);

    await call(app, 'delete', `/customer-accounts/${mine.account.id}`, tokens.gerente).expect(204);

    await request(app.getHttpServer()).get('/customer/me').set('Cookie', mine.cookie).expect(401);
    const order = await db.query('SELECT account_id FROM orders WHERE id = $1', [orderId]);
    expect(order).toEqual([{ account_id: null }]);
    for (const table of ['customer_wishlist_items', 'customer_carts', 'customer_sessions']) {
      expect(await db.query(`SELECT 1 FROM ${table}`)).toHaveLength(0);
    }
  });

  // CA «Attention cannot delete»
  it('Atención recibe 403 y la cuenta sigue', async () => {
    const { account } = await accountWith();

    await call(app, 'delete', `/customer-accounts/${account.id}`, tokens.atencion).expect(403);

    expect(await db.query('SELECT 1 FROM customer_accounts')).toHaveLength(1);
  });

  it('borrar una cuenta que no existe da 404', async () => {
    await call(app, 'delete', `/customer-accounts/${randomUUID()}`, tokens.gerente).expect(404);
  });
}

describe('cuentas del equipo', () => {
  searchCases();
  volumeCases();
  validateCases();
  validateConflictCases();
  validateRefusalCases();
  ordersCases();
  ordersKeptCases();
  deleteCases();
});

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { SqlCustomerSearchReader } from '../../src/customers/infrastructure/persistence/sql-customer-search.reader.js';
import { customerSearchReaderContract } from '../../src/customers/testing/customer-search.reader.contract.js';
import { resetChats } from '../conversations/chat-api.js';
import { call, resetCatalog, seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { placeTestOrder } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';

let app: INestApplication<App>;
let tokens: StaffTokens;

beforeAll(async () => {
  app = await startApp();
  tokens = await seedTokens(app);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
  await resetChats(app);
});

const db = (): DataSource => app.get(DataSource);

// Una clienta con pedidos hechos de verdad (por los casos de uso) y la fecha del último puesta a mano.
async function customerWithOrders(phone: string, name: string, count: number): Promise<void> {
  for (let n = 0; n < count; n++) {
    const variantId = await stockedVariant(app, 5);
    await placeTestOrder(app, { lines: [{ variantId, units: 1 }], phone });
  }
  await db().query('UPDATE customers SET name = $2 WHERE phone = $1', [phone, name]);
}

async function seedCustomer(phone: string, name: string | null): Promise<string> {
  const id = randomUUID();
  await db().query('INSERT INTO customers (id, phone, name) VALUES ($1, $2, $3)', [
    id,
    phone,
    name,
  ]);
  return id;
}

async function seedOrder(phone: string, createdAt: Date): Promise<void> {
  const variantId = await stockedVariant(app, 5);
  const orderId = await placeTestOrder(app, { lines: [{ variantId, units: 1 }], phone });
  await db().query('UPDATE orders SET created_at = $2 WHERE id = $1', [orderId, createdAt]);
}

async function seedChat(phone: string): Promise<string> {
  const id = randomUUID();
  await db().query(
    `INSERT INTO conversations (id, channel, contact_phone, state, state_since)
     VALUES ($1, 'SIMULATOR', $2, 'AGENT', now())`,
    [id, phone]
  );
  return id;
}

customerSearchReaderContract('Postgres', async () => {
  await resetCatalog(app);
  await resetChats(app);
  return {
    reader: new SqlCustomerSearchReader(db()),
    seedCustomer: ({ phone, name }) => seedCustomer(phone, name),
    seedOrder,
    seedChat,
  };
});

describe('GET /customers', () => {
  // AC «Search by name»
  it('Atención busca «jose» y ve a José Pérez con su WhatsApp, 2 pedidos y el último', async () => {
    await customerWithOrders('+59171234567', 'José Pérez', 2);
    await customerWithOrders('+59172345678', 'Ana Rojas', 1);

    const res = await call(app, 'get', '/customers?q=jose', tokens.atencion).expect(200);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      name: 'José Pérez',
      phone: '+59171234567',
      ordersCount: 2,
      conversationId: null,
    });
    expect(typeof res.body.items[0].lastOrderAt).toBe('string');
    expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 1 });
  });

  // AC «Search by WhatsApp digits»
  it('Atención busca «71234567» y ve a la clienta de +59171234567, con su chat', async () => {
    const id = await seedCustomer('+59171234567', 'Ana');
    await seedCustomer('+59172345678', 'Luz');
    const chat = await seedChat('+59171234567');

    const res = await call(app, 'get', '/customers?q=71234567', tokens.gerente).expect(200);

    expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([id]);
    expect(res.body.items[0].conversationId).toBe(chat);
  });
});

describe('GET /customers: permisos', () => {
  // AC «Dispatch cannot search»
  it('Despacho recibe 403', async () => {
    await call(app, 'get', '/customers', tokens.despacho).expect(403);
  });

  it('sin sesión recibe 401', async () => {
    await call(app, 'get', '/customers').expect(401);
  });
});

describe('GET /customers: páginas y texto', () => {
  it('la página 2 trae las que sobran de las 20', async () => {
    for (let n = 1; n <= 25; n++)
      await seedCustomer(`+5917${String(1000000 + n)}`, `Clienta ${String(n)}`);

    const res = await call(app, 'get', '/customers?page=2', tokens.atencion).expect(200);

    expect(res.body.items).toHaveLength(5);
    expect(res.body).toMatchObject({ page: 2, pageSize: 20, total: 25 });
  });

  it('una consulta demasiado larga o una página inválida dan 400', async () => {
    await call(app, 'get', `/customers?q=${'a'.repeat(101)}`, tokens.atencion).expect(400);
    await call(app, 'get', '/customers?page=0', tokens.atencion).expect(400);
  });

  it('un texto con % o comillas no rompe nada y no encuentra a nadie', async () => {
    await seedCustomer('+59171234567', 'Ana');

    const res = await call(
      app,
      'get',
      `/customers?q=${encodeURIComponent(`%'; --`)}`,
      tokens.atencion
    ).expect(200);

    expect(res.body.items).toEqual([]);
  });
});

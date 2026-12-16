import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlAccountOrdersReader } from '../../src/orders/infrastructure/persistence/sql-account-orders.reader.js';
import {
  accountOrdersReaderContract,
  type AccountOrdersWorld,
} from '../../src/orders/testing/account-orders.reader.contract.js';
import { DESK_BASE } from '../../src/orders/testing/order-desk.reader.contract.js';
import { truncateAll } from '../support/db.js';
import { insertAccount, seedAccountOrder } from './orders-sql.js';

let moduleRef: TestingModule;

// Cada llamada a `query` que sale del repositorio de pruebas, sin las de la siembra.
async function queriesOfPage(db: DataSource, accountId: string): Promise<number> {
  const spy = vi.spyOn(db, 'query');
  await new SqlAccountOrdersReader(db).page(accountId, 1, 20);
  const count = spy.mock.calls.length;
  spy.mockRestore();
  return count;
}

const orderLine = (index: number) => ({
  ...{ sku: `PAG-${index}`, productName: 'Sandalia Mia', units: 1, priceCents: 28000 },
  status: 'ACTIVE' as const,
});

async function seedOrders(db: DataSource, accountId: string, count: number): Promise<void> {
  for (let index = 0; index < count; index++) {
    const createdAt = new Date(DESK_BASE.getTime() + index * 60_000);
    const lines = [orderLine(index), orderLine(index + 100)];
    await seedAccountOrder(db, { accountId, status: 'RESERVED', createdAt, lines });
  }
}

// El mundo del contrato sobre la base vacía.
async function ordersWorld(): Promise<AccountOrdersWorld> {
  const db = moduleRef.get(DataSource);
  await truncateAll(db);
  return {
    reader: new SqlAccountOrdersReader(db),
    seedAccount: () => insertAccount(db),
    seed: (spec) => seedAccountOrder(db, spec),
  };
}

describe('SqlAccountOrdersReader (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  accountOrdersReaderContract('SQL + Postgres', ordersWorld);

  it('la página de 20 pedidos hace las mismas consultas que la de 2', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    const [small, big] = [await insertAccount(db), await insertAccount(db)];
    await seedOrders(db, small, 2);
    await seedOrders(db, big, 20);

    const queries = [await queriesOfPage(db, small), await queriesOfPage(db, big)];

    expect(queries[1]).toBe(queries[0]);
    expect(queries[0]).toBe(2);
  });
});

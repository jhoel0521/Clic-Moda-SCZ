import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlDispatchBoardReader } from '../../src/orders/infrastructure/persistence/sql-dispatch-board.reader.js';
import { dispatchBoardReaderContract } from '../../src/orders/testing/dispatch-board.reader.contract.js';
import { at, deskOrder } from '../../src/orders/testing/order-desk.reader.contract.js';
import { truncateAll } from '../support/db.js';
import { seedBoardOrder } from './dispatch-sql.js';

let moduleRef: TestingModule;

const LIMIT = 301;

// Pedidos `PAID` por preparar, cada uno pagado un minuto después del anterior (el número va con el pago).
async function seedPending(db: DataSource, count: number): Promise<number[]> {
  const numbers: number[] = [];
  for (let minute = 0; minute < count; minute++) {
    const order = deskOrder({ status: 'PAID', deliveryMode: 'PICKUP', paidAt: at(minute) });
    numbers.push((await seedBoardOrder(db, { order })).number);
  }
  return numbers;
}

function tooManyCases(): void {
  it('DB «Too many orders»: con 305 abiertos y el límite en 301 quedan los 301 más recientes', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    const numbers = await seedPending(db, 305);

    const rows = await new SqlDispatchBoardReader(db).open(LIMIT);

    expect(rows.map((row) => row.number)).toEqual(numbers.slice(-LIMIT).reverse());
  }, 120_000);
}

function queryCountCases(): void {
  it('DB «Same number of queries»: con 2 y con 20 pedidos, las mismas consultas', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    await seedPending(db, 2);
    const few = await countOpenQueries(db);
    await seedPending(db, 18);
    const many = await countOpenQueries(db);

    expect([few, many]).toEqual([1, 1]);
  }, 60_000);

  it('con pares apartados en devoluciones, la misma única consulta', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    await seedApart(db, 2);
    const few = await countOpenQueries(db);
    await seedApart(db, 18);
    const many = await countOpenQueries(db);

    expect([few, many]).toEqual([1, 1]);
  }, 60_000);
}

// Pedidos `PAID` por preparar de una línea de 2 pares con 1 apartado en una devolución `PAIRS`.
async function seedApart(db: DataSource, count: number): Promise<void> {
  const lines = [{ sku: 'SAN-37', productName: 'Sandalia', units: 2, priceCents: 1000 }];
  const refund = { kind: 'PAIRS' as const, status: 'DUE' as const, amountCents: 1000 };
  const apart = { ...refund, openedAt: at(1), lines: [{ lineNo: 1, units: 1, restock: false }] };
  for (let minute = 0; minute < count; minute++) {
    const order = deskOrder({
      ...{ status: 'PAID', deliveryMode: 'PICKUP', paidAt: at(minute) },
      ...{ lines: [{ ...lines[0], status: 'SOLD' as const }], refunds: [apart] },
    });
    await seedBoardOrder(db, { order });
  }
}

describe('SqlDispatchBoardReader (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  dispatchBoardReaderContract('SQL + Postgres', async () => {
    const db = moduleRef.get(DataSource);
    await truncateAll(db);
    return { reader: new SqlDispatchBoardReader(db), seed: (input) => seedBoardOrder(db, input) };
  });

  tooManyCases();
  queryCountCases();
});

// Un envoltorio que cuenta las consultas y las manda a la base de verdad.
class CountingDataSource {
  queries = 0;
  constructor(private readonly db: DataSource) {}
  query(sql: string, params?: unknown[]): Promise<unknown> {
    this.queries += 1;
    return this.db.query(sql, params);
  }
}

// Cuántas consultas hace `open` ahora.
async function countOpenQueries(db: DataSource): Promise<number> {
  const counted = new CountingDataSource(db);
  await new SqlDispatchBoardReader(counted as unknown as DataSource).open(LIMIT);
  return counted.queries;
}

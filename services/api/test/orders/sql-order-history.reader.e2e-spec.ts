import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlOrderHistoryReader } from '../../src/orders/infrastructure/persistence/sql-order-history.reader.js';
import { deskOrder } from '../../src/orders/testing/order-desk.reader.contract.js';
import {
  orderHistoryReaderContract,
  type HistoryReaderWorld,
} from '../../src/orders/testing/order-history.reader.contract.js';
import { truncateAll } from '../support/db.js';
import { insertDeliveryLog, insertStaffUser, seedDeskOrder } from './orders-sql.js';

let moduleRef: TestingModule;

// El mundo del contrato sobre la base vacía.
async function historyWorld(): Promise<HistoryReaderWorld> {
  const db = moduleRef.get(DataSource);
  await truncateAll(db);
  return {
    reader: new SqlOrderHistoryReader(db),
    staff: (name) => insertStaffUser(db, name),
    paidOrder: async ({ at, by }) => {
      const { id } = await seedDeskOrder(db, deskOrder({ status: 'PAID', paidAt: at }));
      await db.query('UPDATE orders SET payment_claimed_by = $2 WHERE id = $1', [id, by]);
      return id;
    },
    unpaidOrder: async () => (await seedDeskOrder(db, deskOrder())).id,
    log: (entry) => insertDeliveryLog(db, entry),
  };
}

describe('SqlOrderHistoryReader (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  orderHistoryReaderContract('SQL + Postgres', historyWorld);

  it('hace una sola consulta, sin importar cuántas anotaciones tenga', async () => {
    const db = moduleRef.get(DataSource);
    const world = await historyWorld();
    const orderId = await world.paidOrder({ at: new Date(), by: await world.staff('Ana') });
    const spy = vi.spyOn(db, 'query');
    await new SqlOrderHistoryReader(db).read(orderId);
    const count = spy.mock.calls.length;
    spy.mockRestore();

    expect(count).toBe(1);
  });
});

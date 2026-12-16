import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { SqlOrderAccountLinks } from '../../src/orders/infrastructure/persistence/sql-order-account-links.js';
import {
  orderAccountLinksContract,
  type LinksWorld,
} from '../../src/orders/testing/order-account-links.contract.js';
import { truncateAll } from '../support/db.js';
import { insertAccount, seedAccountOrder } from './orders-sql.js';

let moduleRef: TestingModule;

const ACCOUNT_OF = 'SELECT account_id FROM orders WHERE id = $1';

// Una línea con su propia variante, para que el pedido sembrado esté completo.
const lineOf = () => ({
  sku: `SKU-${randomUUID().slice(0, 8)}`,
  productName: 'Zapato de pedido',
  units: 1,
  priceCents: 28000,
  status: 'ACTIVE' as const,
});

// El mundo del contrato sobre la base vacía.
async function linksWorld(): Promise<LinksWorld> {
  const db = moduleRef.get(DataSource);
  await truncateAll(db);
  return {
    links: new SqlOrderAccountLinks(db),
    seedAccount: () => insertAccount(db),
    seedOrder: async (spec) => {
      const input = { ...spec, accountId: spec.accountId ?? null, status: 'RESERVED' as const };
      return (await seedAccountOrder(db, { ...input, lines: [lineOf()] })).id;
    },
    accountOf: async (orderId) => {
      const rows: { account_id: string | null }[] = await db.query(ACCOUNT_OF, [orderId]);
      return rows[0]?.account_id ?? null;
    },
  };
}

describe('SqlOrderAccountLinks (e2e)', () => {
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  orderAccountLinksContract('SQL + Postgres', linksWorld, { concurrent: true });
});

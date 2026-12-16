import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import {
  CUSTOMER_ACCOUNTS_REPOSITORY,
  type CustomerAccountsRepository,
} from '../../src/accounts/domain/customer-accounts.repository.port.js';
import {
  WISHLIST_REPOSITORY,
  type WishlistRepository,
} from '../../src/accounts/domain/wishlist.repository.port.js';
import { AccountEmail } from '../../src/accounts/domain/value-objects/account-email.vo.js';
import { wishlistContract } from '../../src/accounts/testing/wishlist.contract.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { truncateAccounts } from './accounts-sql.js';

let moduleRef: TestingModule;
let db: DataSource;

beforeAll(async () => {
  moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  db = moduleRef.get(DataSource);
});

afterAll(async () => {
  await moduleRef.close();
});

// Un producto real: una variante con un nombre único y el producto al que pertenece.
async function seedProduct(): Promise<string> {
  const suffix = randomUUID().slice(0, 8);
  const variant = await insertVariant(db, { productName: `Deseo ${suffix}`, sku: `DES-${suffix}` });
  const rows: { product_id: string }[] = await db.query(
    'SELECT product_id FROM product_variants WHERE id = $1',
    [variant.value]
  );
  return rows[0].product_id;
}

// La MISMA suite del fake, contra Postgres.
wishlistContract('TypeORM + Postgres', async () => {
  await truncateAccounts(db);
  const accounts = moduleRef.get<CustomerAccountsRepository>(CUSTOMER_ACCOUNTS_REPOSITORY, {
    strict: false,
  });
  return {
    repo: moduleRef.get<WishlistRepository>(WISHLIST_REPOSITORY, { strict: false }),
    seedProduct,
    seedAccount: async () => {
      const email = AccountEmail.of(`${randomUUID()}@correo.bo`);
      return (await accounts.create({ email, passwordHash: 'h', now: new Date() })).id;
    },
  };
});

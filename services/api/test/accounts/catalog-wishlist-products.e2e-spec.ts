import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CatalogWishlistProducts } from '../../src/accounts/infrastructure/catalog/catalog-wishlist-products.adapter.js';
import { wishlistProductsContract } from '../../src/accounts/testing/wishlist-products.contract.js';
import { FindPublishedProductIdUseCase } from '../../src/catalog/application/use-cases/find-published-product-id.use-case.js';
import { ListPublicCardsUseCase } from '../../src/catalog/application/use-cases/list-public-cards.use-case.js';
import { truncateAll } from '../support/db.js';
import { startApp } from '../support/http.js';
import { insertListedProduct } from './accounts-sql.js';

let app: INestApplication<App>;
let db: DataSource;

beforeAll(async () => {
  app = await startApp();
  db = app.get(DataSource);
});

afterAll(async () => {
  await app.close();
});

const adapter = (): CatalogWishlistProducts =>
  new CatalogWishlistProducts(
    app.get(FindPublishedProductIdUseCase),
    app.get(ListPublicCardsUseCase)
  );

// El contrato de 5.6, el mismo del fake, contra el adaptador y Postgres.
wishlistProductsContract('catalog + Postgres', async () => {
  await truncateAll(db);
  return {
    port: adapter(),
    seedProduct: (input) => insertListedProduct(db, input),
    setPublished: async (id, value) => {
      await db.query('UPDATE products SET active = $2 WHERE id = $1', [id, value]);
    },
  };
});

describe('CatalogWishlistProducts: forma de la tarjeta', () => {
  it('WL «Card shape»: las claves son las de una tarjeta de GET /public/catalog', async () => {
    await truncateAll(db);
    const ids = [
      await insertListedProduct(db, { slug: 'forma-a' }),
      await insertListedProduct(db, { slug: 'forma-b' }),
    ];

    const cards = await adapter().cards(ids);
    const listed = await request(app.getHttpServer()).get('/public/catalog').expect(200);

    const publicKeys = Object.keys(listed.body.items[0]).sort();
    expect(cards.size).toBe(2);
    for (const card of cards.values()) expect(Object.keys(card).sort()).toEqual(publicKeys);
  });
});

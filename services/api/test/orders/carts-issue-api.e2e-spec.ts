import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { resetCatalog, startApp } from '../support/http.js';
import { stockedVariant } from '../support/work.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ env: { CART_ISSUE_LIMIT: '1000' } });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const db = (): DataSource => app.get(DataSource);
const issue = (body: object) => request(app.getHttpServer()).post('/public/carts').send(body);
const cartCount = async (): Promise<number> =>
  (await db().query('SELECT count(*)::int AS n FROM carts'))[0].n;
const one = (variantId: string, units = 1) => ({ variantId, units });

// Rechazo de negocio: 422 con el campo indicado y ningún carrito guardado.
async function expectRefused(body: object, fields: string[]): Promise<void> {
  const res = await issue(body).expect(422);
  expect(res.body.error).toBe('FIELD_VALIDATION');
  expect(res.body.issues.map((issue: { field: string }) => issue.field)).toEqual(fields);
  expect(await cartCount()).toBe(0);
}

function issuedCases(): void {
  it('CC «Cart issued»: 201 con un código de 8 caracteres y vencimiento a 24 horas, con su ref', async () => {
    const lines = [one(await stockedVariant(app, 2)), one(await stockedVariant(app, 2), 2)];
    const before = Date.now();

    const res = await issue({ lines, ref: 'live-nov' }).expect(201);

    expect(res.body.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    const expiresAt = new Date(res.body.expiresAt).getTime();
    expect(Math.abs(expiresAt - (before + 24 * 3_600_000))).toBeLessThan(10_000);
    const [row] = await db().query('SELECT ref, lines FROM carts WHERE code = $1', [res.body.code]);
    expect(row.ref).toBe('live-nov');
    expect(row.lines).toEqual(lines);
  });

  it('CC «Altered price ignored»: el precio no se guarda en el carrito', async () => {
    const variantId = await stockedVariant(app, 1);

    const res = await issue({ lines: [{ variantId, units: 1, price: 1, priceCents: 100 }] }).expect(
      201
    );

    const [row] = await db().query('SELECT lines FROM carts WHERE code = $1', [res.body.code]);
    expect(row.lines).toEqual([{ variantId, units: 1 }]);
  });
}

function shapeCases(): void {
  it('CC «Empty cart»: 422 en lines', async () => {
    await expectRefused({ lines: [] }, ['lines']);
  });

  it('CC «Cart body with the wrong shape»: 400 y ningún código', async () => {
    await issue({ lines: 'texto' }).expect(400);

    expect(await cartCount()).toBe(0);
  });

  it('CC «Cart too large»: 11 líneas y 11 unidades en 2 líneas dan 422 en lines', async () => {
    const eleven = Array.from({ length: 11 }, () => one(randomUUID()));
    await expectRefused({ lines: eleven }, ['lines']);

    const pair = [one(await stockedVariant(app, 9), 6), one(await stockedVariant(app, 9), 5)];
    await expectRefused({ lines: pair }, ['lines']);
  });

  it('CC «Zero units and repeated variant»: lines[0].units y lines[1].variantId', async () => {
    const variantId = await stockedVariant(app, 3);
    await expectRefused({ lines: [one(variantId, 0)] }, ['lines[0].units']);

    await expectRefused({ lines: [one(variantId), one(variantId)] }, ['lines[1].variantId']);
  });

  it('CC «Invalid ref»: 422 en ref', async () => {
    const lines = [one(await stockedVariant(app, 1))];

    await expectRefused({ lines, ref: 'Live Nov!' }, ['ref']);
  });
}

function unpublishedCases(): void {
  it('CC «Unpublished variant»: producto inactivo, 422 en lines[0].variantId', async () => {
    const variantId = await stockedVariant(app, 1);
    await db().query(
      'UPDATE products SET active = false WHERE id = (SELECT product_id FROM product_variants WHERE id = $1)',
      [variantId]
    );

    await expectRefused({ lines: [one(variantId)] }, ['lines[0].variantId']);
  });

  it('CC «Variant of an inactive category»: 422 en lines[0].variantId', async () => {
    const variantId = await stockedVariant(app, 1);
    await db().query(
      `UPDATE categories SET active = false WHERE id = (
         SELECT p.category_id FROM products p JOIN product_variants v ON v.product_id = p.id WHERE v.id = $1)`,
      [variantId]
    );

    await expectRefused({ lines: [one(variantId)] }, ['lines[0].variantId']);
  });
}

function inactiveVariantCases(): void {
  it('CC «Inactive variant of a published product»: 422 en lines[0].variantId', async () => {
    const productName = `Producto ${randomUUID()}`;
    const inactive = await insertVariant(db(), { productName, sku: `SKU-${randomUUID()}` });
    await insertVariant(db(), { productName, sku: `SKU-${randomUUID()}`, size: '39' });
    await db().query('UPDATE product_variants SET active = false WHERE id = $1', [inactive.value]);

    await expectRefused({ lines: [one(inactive.value)] }, ['lines[0].variantId']);
  });

  it('CC «Unknown variant»: 422 en lines[0].variantId', async () => {
    await expectRefused({ lines: [one(randomUUID())] }, ['lines[0].variantId']);
  });
}

function purgeCases(): void {
  it('CC «Purge on issue»: borra 100 de 150 vencidos sin usar y conserva los consumidos', async () => {
    const insert = `INSERT INTO carts (code, lines, expires_at, consumed_at, order_id)
      SELECT lpad(to_hex(g + $3), 8, '0'), '[]'::jsonb, now() - interval '1 hour', $1::timestamptz, $2::uuid
      FROM generate_series(1, $4) AS g`;
    await db().query(insert, [null, null, 0, 150]);
    await db().query(insert, [new Date(), randomUUID(), 1000, 5]);
    const lines = [one(await stockedVariant(app, 1))];

    await issue({ lines }).expect(201);

    const expiredLeft = await db().query(
      'SELECT count(*)::int AS n FROM carts WHERE expires_at <= now() AND consumed_at IS NULL'
    );
    const consumed = await db().query(
      'SELECT count(*)::int AS n FROM carts WHERE consumed_at IS NOT NULL'
    );
    expect(expiredLeft[0].n).toBe(50);
    expect(consumed[0].n).toBe(5);
    expect(await cartCount()).toBe(56);
  });
}

describe('POST /public/carts: emisión y validación', () => {
  issuedCases();
  shapeCases();
  unpublishedCases();
  inactiveVariantCases();
  purgeCases();
});

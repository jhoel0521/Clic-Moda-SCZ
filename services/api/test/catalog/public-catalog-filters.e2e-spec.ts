import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { resetCatalog, startApp } from '../support/http.js';

let app: INestApplication<App>;
let db: DataSource;

beforeAll(async () => {
  app = await startApp();
  db = app.get(DataSource);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetCatalog(app);
});

const get = (path: string) => request(app.getHttpServer()).get(`/public/catalog${path}`);

// Un modelo con sus variantes: [talla, color, precio en Bs, disponible].
type Spec = [string, string | null, number, number];

async function seed(name: string, category: string, variants: Spec[]): Promise<void> {
  const slug = category.toLowerCase();
  await db.query(
    `INSERT INTO categories (id, name, slug) VALUES (gen_random_uuid(), $1, $2) ON CONFLICT DO NOTHING`,
    [category, slug]
  );
  const [product]: { id: string }[] = await db.query(
    `INSERT INTO products (id, category_id, name, slug)
     SELECT gen_random_uuid(), c.id, $1, $2 FROM categories c WHERE c.slug = $3 RETURNING id`,
    [name, name.toLowerCase().replace(/ /g, '-'), slug]
  );
  for (const [index, [size, color, price, available]] of variants.entries()) {
    const sku = `${name}-${String(index)}`;
    const [variant]: { id: string }[] = await db.query(
      `INSERT INTO product_variants (id, product_id, sku, size, color, price_cents, active)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, true) RETURNING id`,
      [product?.id, sku, size, color, price * 100]
    );
    await db.query('INSERT INTO stock_levels (variant_id, on_hand, reserved) VALUES ($1, $2, 0)', [
      variant?.id,
      available,
    ]);
  }
}

async function seedCatalog(): Promise<void> {
  await seed('Botin Alba', 'Botines', [
    ['36', 'negro', 100, 5],
    ['37', 'negro charol', 200, 0],
  ]);
  await seed('Sandalia Brisa', 'Sandalias', [
    ['36', 'Negro', 150, 0],
    ['37', 'Azul Marino', 150, 3],
  ]);
  await seed('Sandalia Costa', 'Sandalias', [
    ['36', 'azul', 150, 2],
    ['38', null, 90, 1],
  ]);
}

const names = (body: { items: { name: string }[] }): string[] =>
  body.items.map((i) => i.name).sort();

describe('Catálogo público: filtros repetibles', () => {
  it('varias tallas y categorías se suman; entre grupos se cruza en la misma variante', async () => {
    await seedCatalog();

    expect(names((await get('?size=36&size=38').expect(200)).body)).toEqual([
      ...['Botin Alba', 'Sandalia Brisa', 'Sandalia Costa'],
    ]);
    expect(
      names((await get('?category=botines&category=sandalias').expect(200)).body)
    ).toHaveLength(3);
    expect(names((await get('?size=37&color=negro').expect(200)).body)).toEqual(['Botin Alba']);
    expect(names((await get('?size=36&color=negro&available=1').expect(200)).body)).toEqual([
      'Botin Alba',
    ]);
    expect(names((await get('?price=90-99.99&price=200-200').expect(200)).body)).toEqual([
      ...['Botin Alba', 'Sandalia Costa'],
    ]);
  });
});

describe('Catálogo público: valores inválidos', () => {
  it('un valor desconocido no es un error y un precio mal escrito da 400', async () => {
    await seedCatalog();

    expect((await get('?size=99&color=nada').expect(200)).body.total).toBe(0);
    for (const bad of ['abc', '200-100', '-5', '10-', '1e3-2e3', '10-20-30']) {
      await get(`?price=${bad}`).expect(400);
      await get(`/filters?price=${bad}`).expect(400);
    }
  });
});

describe('Catálogo público: /filters', () => {
  it('trae el contrato con conteos de modelos, formato de dinero y orden fijo', async () => {
    await seedCatalog();

    const res = await get('/filters?size=36').expect(200);

    expect(res.body.total).toBe(3);
    expect(res.body.availableCount).toBe(2);
    expect(res.body.categories).toEqual([
      { name: 'Botines', slug: 'botines', count: 1 },
      { name: 'Sandalias', slug: 'sandalias', count: 2 },
    ]);
    expect(res.body.sizes).toEqual([
      ...[
        { size: '36', count: 3 },
        { size: '37', count: 2 },
        { size: '38', count: 1 },
      ],
    ]);
    expectColorAndPrices(res.body);
  });
});

// Colores y precios de `/filters?size=36`.
function expectColorAndPrices(body: { colors: unknown; prices: unknown }): void {
  expect(body.colors).toEqual([
    ...[
      { key: 'azul', name: 'Azul', count: 1 },
      { key: 'negro', name: 'Negro', count: 2 },
    ],
  ]);
  expect(body.prices).toEqual([
    ...[
      { min: '90.00', max: '90.00', count: 0 },
      { min: '100.00', max: '100.00', count: 1 },
    ],
    ...[
      { min: '150.00', max: '150.00', count: 2 },
      { min: '200.00', max: '200.00', count: 0 },
    ],
  ]);
}

describe('Catálogo público: /filters, total y caché', () => {
  it('el total es el del listado con los mismos filtros', async () => {
    await seedCatalog();
    const queries = [
      '',
      '?size=36',
      '?size=37&color=negro',
      '?category=sandalias&available=1',
      '?q=costa&size=38',
      '?price=100-150',
    ];

    for (const query of queries) {
      const listed = (await get(query).expect(200)).body.total;
      expect([query, (await get(`/filters${query}`).expect(200)).body.total]).toEqual([
        query,
        listed,
      ]);
    }
  });
});

describe('Catálogo público: /filters, caché', () => {
  it('ETag por consulta: otra consulta da otro cuerpo y el mismo ETag da 304', async () => {
    await seedCatalog();

    const first = await get('/filters?size=36').expect(200);
    const other = await get('/filters?size=37').expect(200);

    expect(first.headers.etag).not.toBe(other.headers.etag);
    expect(first.headers['cache-control']).toContain('max-age=15');
    await get('/filters?size=36')
      .set('If-None-Match', first.headers.etag as string)
      .expect(304);
  });
});

describe('Catálogo público: /filters, inyección', () => {
  it('un intento de inyección es solo texto', async () => {
    await seedCatalog();
    // Cabe en el tope de 20 caracteres de las tallas: así llega a la consulta y se prueba que va como dato.
    const evil = encodeURIComponent("'; DROP TABLE x;--");

    const res = await get(`/filters?size=${evil}&category=${evil}&color=${evil}&q=${evil}`).expect(
      200
    );

    expect(res.body.total).toBe(0);
    expect((await get('').expect(200)).body.total).toBe(3);
  });
});

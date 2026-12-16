import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { resetCatalog, startApp } from '../support/http.js';

let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp();
  await resetCatalog(app);
});

afterAll(async () => {
  await resetCatalog(app);
  await app.close();
});

// 500 modelos y 4.000 variantes (8 tallas), 10 categorías, 12 colores y precios variados.
async function seedLarge(db: DataSource): Promise<void> {
  await db.query(
    `INSERT INTO categories (id, name, slug)
     SELECT gen_random_uuid(), 'Categoria ' || n, 'categoria-' || n FROM generate_series(1, 10) n`
  );
  await db.query(
    `INSERT INTO products (id, category_id, name, slug)
     SELECT gen_random_uuid(), (SELECT id FROM categories WHERE slug = 'categoria-' || (1 + n % 10)),
            'Modelo ' || n, 'modelo-' || n FROM generate_series(1, 500) n`
  );
  await db.query(
    `INSERT INTO product_variants (id, product_id, sku, size, color, price_cents, active)
     SELECT gen_random_uuid(), p.id, 'SKU-' || p.slug || '-' || s, (34 + s)::text,
            (ARRAY['negro','negro charol','blanco','café chocolate','azul marino','rojo','beige','vino','dorado','gris','verde','animal print'])[1 + (s + length(p.slug)) % 12],
            (5000 + ((s * 7919 + length(p.slug) * 104729) % 60000)), true
       FROM products p, generate_series(1, 8) s`
  );
  await db.query(
    `INSERT INTO stock_levels (variant_id, on_hand, reserved)
     SELECT id, (abs(hashtext(sku)) % 4)::int, 0 FROM product_variants`
  );
}

describe('Catálogo público: /filters con 500 modelos y 4.000 variantes', () => {
  it('responde en menos de 100 ms (mediana de 20 llamadas) y deja el tiempo en el informe', async () => {
    await seedLarge(app.get(DataSource));
    const url = '/public/catalog/filters?size=36&size=38&color=negro&available=1';
    await request(app.getHttpServer()).get(url).expect(200); // calienta

    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      const res = await request(app.getHttpServer()).get(url).expect(200);
      times.push(performance.now() - start);
      expect(res.body.total).toBeGreaterThan(0);
    }
    times.sort((a, b) => a - b);
    const median = times[10] ?? 0;
    console.log(
      `filters(500 modelos, 4000 variantes): mediana ${median.toFixed(1)} ms, p95 ${(times[18] ?? 0).toFixed(1)} ms`
    );
    expect(median).toBeLessThan(100);
  });
});

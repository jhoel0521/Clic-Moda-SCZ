import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { OPEN_CUSTOMER_LIMITS, signUpCustomer } from '../support/accounts.js';
import { truncateAll } from '../support/db.js';
import { startApp } from '../support/http.js';
import { insertListedProduct, insertWishlistItem } from './accounts-sql.js';

// Sembrar 100 productos con SQL a mano tarda más que el tiempo por defecto de una prueba.
const SEED_TIMEOUT_MS = 60_000;
const FULL_MESSAGE = 'Tu lista llegó a 100 productos. Quita alguno para guardar otro';

let app: INestApplication<App>;
let db: DataSource;

beforeAll(async () => {
  app = await startApp({ env: OPEN_CUSTOMER_LIMITS });
  db = app.get(DataSource);
});

beforeEach(async () => {
  await truncateAll(db);
});

afterAll(async () => {
  await app.close();
});

const line = (sku: string, units = 1) => ({ slug: `producto-${sku}`, sku, units });
const url = (path: string): string => `/customer${path}`;

const get = (path: string, cookie?: string): request.Test => {
  const req = request(app.getHttpServer()).get(url(path));
  return cookie ? req.set('Cookie', cookie) : req;
};

const send = (method: 'put' | 'delete', path: string, cookie: string, body?: object) => {
  const req = request(app.getHttpServer())[method](url(path)).set('Cookie', cookie);
  return body ? req.send(body) : req;
};

const putCart = (cookie: string, lines: object[]): request.Test =>
  send('put', '/cart', cookie, { lines });

function cartCases(): void {
  it('una cuenta nueva pide su carrito y recibe `{ lines: [] }`', async () => {
    const { cookie } = await signUpCustomer(app);

    const res = await get('/cart', cookie).expect(200);

    expect(res.body).toEqual({ lines: [] });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  // SV «Replace the cart»
  it('guardar un carrito reemplaza al anterior entero, también por uno vacío', async () => {
    const { cookie } = await signUpCustomer(app);
    await putCart(cookie, [line('A-1'), line('B-2', 2)]).expect(200);

    await putCart(cookie, [line('C-3')]).expect(200);
    expect((await get('/cart', cookie)).body).toEqual({ lines: [line('C-3')] });

    expect((await putCart(cookie, []).expect(200)).body).toEqual({ lines: [] });
    expect((await get('/cart', cookie)).body).toEqual({ lines: [] });
  });
}

function cartLimitCases(): void {
  // SV «Too many lines»
  it('51 líneas dan 422 en `lines` y el carrito no cambia', async () => {
    const { cookie } = await signUpCustomer(app);
    await putCart(cookie, [line('A-1')]).expect(200);

    const lines = Array.from({ length: 51 }, (_, index) => line(`SKU-${String(index)}`));
    const res = await putCart(cookie, lines).expect(422);

    expect(res.body.issues.map((issue: { field: string }) => issue.field)).toContain('lines');
    expect((await get('/cart', cookie)).body).toEqual({ lines: [line('A-1')] });
  });

  // SV «Extra key»
  it('una clave que no es slug, sku ni units se ignora y no se guarda', async () => {
    const { account, cookie } = await signUpCustomer(app);

    const res = await putCart(cookie, [{ ...line('A-1'), price: 1 }]).expect(200);

    expect(res.body).toEqual({ lines: [line('A-1')] });
    const rows: { lines: object[] }[] = await db.query(
      'SELECT lines FROM customer_carts WHERE account_id = $1',
      [account.id]
    );
    expect(rows[0]?.lines).toEqual([line('A-1')]);
  });
}

function cartAccessCases(): void {
  // SV «Without a session»
  it('sin sesión, leer y guardar dan 401', async () => {
    await get('/cart').expect(401);
    await request(app.getHttpServer()).put(url('/cart')).send({ lines: [] }).expect(401);
  });

  // SV «Another account's cart»
  it('cada cuenta lee solo su carrito', async () => {
    const [ana, luz] = [await signUpCustomer(app), await signUpCustomer(app)];
    await putCart(ana.cookie, [line('ANA-1')]).expect(200);
    await putCart(luz.cookie, [line('LUZ-1', 3)]).expect(200);

    expect((await get('/cart', ana.cookie)).body).toEqual({ lines: [line('ANA-1')] });
    expect((await get('/cart', luz.cookie)).body).toEqual({ lines: [line('LUZ-1', 3)] });
  });
}

describe('carrito guardado', () => {
  cartCases();
  cartLimitCases();
  cartAccessCases();
});

const savedItems = async (cookie: string): Promise<string[]> =>
  (await get('/wishlist', cookie).expect(200)).body.items.map(
    (card: { slug: string }) => card.slug
  );

function saveCases(): void {
  // WL «Save a product»
  it('guardar un publicado da 200 y queda en la lista; guardarlo dos veces no lo duplica', async () => {
    await insertListedProduct(db, { slug: 'sandalia-mia' });
    const { cookie } = await signUpCustomer(app);

    const res = await send('put', '/wishlist/sandalia-mia', cookie).expect(200);
    await send('put', '/wishlist/sandalia-mia', cookie).expect(200);

    expect(res.body).toEqual({ saved: true });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(await savedItems(cookie)).toEqual(['sandalia-mia']);
  });

  // WL «Unpublished product»
  it('un `slug` de un producto inactivo o inexistente da 404 y la lista no cambia', async () => {
    await insertListedProduct(db, { slug: 'oculta', published: false });
    const { cookie } = await signUpCustomer(app);

    const res = await send('put', '/wishlist/oculta', cookie).expect(404);
    await send('put', '/wishlist/no-existe', cookie).expect(404);

    expect(res.body.error).toBe('PRODUCT_NOT_FOUND');
    expect(await savedItems(cookie)).toEqual([]);
  });

  it('la lista trae primero lo último que se guardó', async () => {
    for (const slug of ['a', 'b', 'c']) await insertListedProduct(db, { slug });
    const { cookie } = await signUpCustomer(app);
    for (const slug of ['a', 'b', 'c']) await send('put', `/wishlist/${slug}`, cookie).expect(200);

    expect(await savedItems(cookie)).toEqual(['c', 'b', 'a']);
  });
}

// Siembra 100 productos y los deja guardados en la lista de la cuenta, directo en la tabla.
async function fillList(accountId: string): Promise<string[]> {
  const ids: string[] = [];
  for (let index = 0; index < 100; index++) {
    const id = await insertListedProduct(db, { slug: `lista-${String(index)}` });
    await insertWishlistItem(db, accountId, id, new Date(Date.now() - (100 - index) * 1000));
    ids.push(id);
  }
  return ids;
}

function fullListCases(): void {
  // WL «Full list»
  it(
    'con 100 publicados, guardar otro da 422 en `slug` con el mensaje del tope',
    async () => {
      const { account, cookie } = await signUpCustomer(app);
      await fillList(account.id);
      await insertListedProduct(db, { slug: 'una-mas' });

      const res = await send('put', '/wishlist/una-mas', cookie).expect(422);

      expect(res.body.issues).toEqual([{ field: 'slug', message: FULL_MESSAGE }]);
    },
    SEED_TIMEOUT_MS
  );

  // WL «Full list with an unpublished product»
  it(
    'un despublicado guardado no ocupa lugar: con 99 publicados y uno oculto, entra otro',
    async () => {
      const { account, cookie } = await signUpCustomer(app);
      const ids = await fillList(account.id);
      await db.query('UPDATE products SET active = false WHERE id = $1', [ids[0]]);
      await insertListedProduct(db, { slug: 'una-mas' });

      await send('put', '/wishlist/una-mas', cookie).expect(200);

      expect(await savedItems(cookie)).toContain('una-mas');
    },
    SEED_TIMEOUT_MS
  );
}

function askAndRemoveCases(): void {
  // WL «Remove twice»
  it('quitar dos veces responde 204 las dos y el producto sale de la lista', async () => {
    await insertListedProduct(db, { slug: 'sandalia-mia' });
    const { cookie } = await signUpCustomer(app);
    await send('put', '/wishlist/sandalia-mia', cookie).expect(200);

    await send('delete', '/wishlist/sandalia-mia', cookie).expect(204);
    await send('delete', '/wishlist/sandalia-mia', cookie).expect(204);
    await send('delete', '/wishlist/no-existe', cookie).expect(204);

    expect(await savedItems(cookie)).toEqual([]);
  });

  // WL «Saved product»
  it('preguntar por un guardado responde `{ saved: true }`', async () => {
    await insertListedProduct(db, { slug: 'sandalia-mia' });
    const { cookie } = await signUpCustomer(app);
    await send('put', '/wishlist/sandalia-mia', cookie).expect(200);

    expect((await get('/wishlist/sandalia-mia', cookie).expect(200)).body).toEqual({ saved: true });
  });

  // WL «Not saved or unknown»
  it('un producto no guardado y un `slug` que no existe responden `{ saved: false }`', async () => {
    await insertListedProduct(db, { slug: 'sandalia-mia' });
    const { cookie } = await signUpCustomer(app);

    expect((await get('/wishlist/sandalia-mia', cookie).expect(200)).body).toEqual({
      saved: false,
    });
    expect((await get('/wishlist/no-existe', cookie).expect(200)).body).toEqual({ saved: false });
  });
}

function unpublishCases(): void {
  // WL «Product unpublished after saving»
  it('un producto que se desactiva sale de la lista y vuelve al activarlo', async () => {
    await insertListedProduct(db, { slug: 'cambia' });
    const { cookie } = await signUpCustomer(app);
    await send('put', '/wishlist/cambia', cookie).expect(200);

    await db.query("UPDATE products SET active = false WHERE slug = 'cambia'");
    expect(await savedItems(cookie)).toEqual([]);

    await db.query("UPDATE products SET active = true WHERE slug = 'cambia'");
    expect(await savedItems(cookie)).toEqual(['cambia']);
  });

  it('sin sesión, las rutas de la lista dan 401', async () => {
    await get('/wishlist').expect(401);
    await get('/wishlist/sandalia-mia').expect(401);
    await request(app.getHttpServer()).put(url('/wishlist/sandalia-mia')).expect(401);
    await request(app.getHttpServer()).delete(url('/wishlist/sandalia-mia')).expect(401);
  });
}

describe('lista de deseos', () => {
  saveCases();
  fullListCases();
  askAndRemoveCases();
  unpublishCases();
});

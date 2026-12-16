import { describe, expect, it, vi } from 'vitest';
import {
  CATALOG_TTL_MS,
  CatalogUnavailableError,
  RETRY_AFTER_MS,
  createCatalogClient,
  filtersQuery,
  listQuery,
} from './catalog';

const page = (total: number) => ({ items: [], total, page: 1, pageSize: 12 });

function world() {
  const clock = { t: 1_000_000 };
  const state = { total: 1, failing: false, status: 200 };
  const fetcher = vi.fn(() =>
    state.failing
      ? Promise.reject(new Error('API caída'))
      : Promise.resolve(Response.json(page(state.total), { status: state.status }))
  );
  const client = createCatalogClient({
    fetcher,
    now: () => clock.t,
    base: () => 'http://api.test',
  });
  return { clock, state, fetcher, client };
}

describe('listQuery', () => {
  it('arma los parámetros en orden fijo y omite lo que es por omisión', () => {
    expect(listQuery({})).toBe('');
    expect(listQuery({ page: 1, sort: 'new' })).toBe('');
    expect(
      listQuery({
        sort: 'price_asc',
        q: 'bota',
        page: 2,
        available: true,
        size: ['38', '36'],
        color: ['negro'],
        price: ['100-130'],
        category: ['botas'],
      })
    ).toBe(
      '?page=2&category=botas&size=36&size=38&color=negro&price=100-130&q=bota&available=1&sort=price_asc'
    );
  });
});

describe('filtersQuery', () => {
  it('lleva los mismos filtros que la lista, sin página, tamaño ni orden', () => {
    expect(filtersQuery()).toBe('');
    expect(filtersQuery({ size: ['37', '36'], color: ['negro'], available: true, q: 'a' })).toBe(
      '?size=36&size=37&color=negro&q=a&available=1'
    );
  });
});

describe('listQuery: pageSize', () => {
  it('lo escribe después de page y solo si no es 12', () => {
    expect(listQuery({ page: 2, pageSize: 24, category: ['botas'] })).toBe(
      '?page=2&pageSize=24&category=botas'
    );
    expect(listQuery({ page: 2, pageSize: 12, category: ['botas'] })).toBe(
      '?page=2&category=botas'
    );
    expect(listQuery({ pageSize: 24 })).toBe('?pageSize=24');
  });
});

describe('caché del catálogo', () => {
  it('dentro de 15 s no vuelve a pedirlo a la API', async () => {
    const { client, fetcher, clock } = world();

    await client.list({});
    clock.t += CATALOG_TTL_MS - 1;
    await client.list({});

    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('cada URL tiene su propia entrada', async () => {
    const { client, fetcher } = world();

    await client.list({});
    await client.list({ category: ['botas'] });

    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('un cambio de stock se ve antes de 60 s (15 s de la API + 15 s de aquí)', async () => {
    const { client, state, clock } = world();
    await client.list({});

    state.total = 2;
    clock.t += 15_000 + CATALOG_TTL_MS;

    expect((await client.list({})).total).toBe(2);
    expect(15_000 + CATALOG_TTL_MS).toBeLessThan(60_000);
  });
});

describe('respaldo ante fallos', () => {
  it('si la API falla entrega el último valor y reintenta a los 5 s', async () => {
    const { client, state, fetcher, clock } = world();
    await client.list({});
    state.failing = true;
    clock.t += CATALOG_TTL_MS;

    expect((await client.list({})).total).toBe(1);
    await client.list({});
    expect(fetcher).toHaveBeenCalledTimes(2);
    clock.t += RETRY_AFTER_MS;
    await client.list({});
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('si nunca hubo un valor lanza CatalogUnavailableError', async () => {
    const { client, state } = world();
    state.failing = true;

    await expect(client.list({})).rejects.toThrow(CatalogUnavailableError);
  });
});

describe('detalle de producto', () => {
  it('un 404 devuelve null y no se guarda en la caché', async () => {
    const { client, state, fetcher } = world();
    state.status = 404;

    expect(await client.product('no-existe')).toBeNull();
    expect(await client.product('no-existe')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('codifica el slug en la URL', async () => {
    const { client, fetcher } = world();

    await client.product('a/b');

    expect(fetcher).toHaveBeenCalledWith(
      'http://api.test/public/catalog/products/a%2Fb',
      expect.anything()
    );
  });
});

describe('límite de la caché', () => {
  it('no crece sin tope con URLs distintas (recuerda solo las últimas 200)', async () => {
    const { client, fetcher } = world();

    for (let n = 0; n < 250; n++) await client.list({ q: `q${String(n)}` });
    await client.list({ q: 'q0' }); // ya no está: vuelve a pedirse

    expect(fetcher).toHaveBeenCalledTimes(251);
  });
});

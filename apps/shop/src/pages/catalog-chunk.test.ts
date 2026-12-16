import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CardProduct } from '../lib/catalog';
import { card, page, stubApi, withWhatsapp, type ApiWorld } from '../test/api-stub';
import { testLocals } from '../test/locals';
import Catalogo from './catalogo.astro';
import Mas from './catalogo/mas.astro';

afterEach(() => vi.unstubAllGlobals());

const products = (n: number, from = 0): CardProduct[] =>
  Array.from({ length: n }, (_, i) =>
    card({ slug: `m${from + i}`, name: `Modelo ${from + i}`, price: String(100 + from + i) })
  );

const FILTERS = {
  total: 3,
  categories: [{ name: 'Botas', slug: 'botas', count: 3 }],
  sizes: [
    { size: '38', count: 2 },
    { size: '39', count: 1 },
  ],
  colors: [{ key: 'negro', name: 'Negro', count: 3 }],
  prices: [{ min: 349, max: 349, count: 3 }],
  availableCount: 3,
};
const BASE = 'https://tienda.test';

async function serve(
  component: typeof Mas | typeof Catalogo,
  world: ApiWorld,
  path: string
): Promise<Response> {
  const calls = stubApi({ settings: withWhatsapp(), filters: FILTERS, ...world });
  lastCalls = calls;
  const container = await AstroContainer.create();
  return container.renderToResponse(component, {
    request: new Request(`${BASE}${path}`),
    locals: testLocals(),
  });
}

let lastCalls: ReturnType<typeof stubApi> = [];
const listUrls = (): string[] =>
  lastCalls.filter((call) => call.pathname === '/public/catalog').map((call) => call.search);

const fragment = (world: ApiWorld, path = '/catalogo/mas') => serve(Mas, world, path);
const catalogPage = async (world: ApiWorld, path = '/catalogo'): Promise<string> =>
  (await serve(Catalogo, world, path)).text();

function fragmentCases(): void {
  it('SF Fragment headers: 200, noindex, sin cabecera ni pie y con el total', async () => {
    const response = await fragment(
      { list: page(products(6, 24), { total: 30, page: 2, pageSize: 24 }) },
      '/catalogo/mas?pagina=2'
    );
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(response.headers.get('cache-control')).toBeNull();
    expect(html).toContain('data-total="30"');
    expect(html).not.toMatch(/<(header|footer|nav)/);
    expect(html.match(/class="masonry-block"/g)).toHaveLength(2);
  });
}

function pastEndCases(): void {
  it('SF Page past the end: 200 sin tarjetas y sin enlace a la página siguiente', async () => {
    const response = await fragment(
      { list: page([], { total: 30, page: 99, pageSize: 24 }) },
      '/catalogo/mas?pagina=99'
    );
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).not.toContain('masonry-block');
    expect(html).not.toContain('data-next');
  });
}

function nextLinkCases(): void {
  it('con una página siguiente, el enlace conserva los filtros: página y fragmento', async () => {
    const html = await (
      await fragment(
        { list: page(products(24), { total: 50, pageSize: 24 }) },
        '/catalogo/mas?categoria=botas&orden=precio-asc'
      )
    ).text();

    const and = '&(#38|amp);';
    expect(html).toMatch(
      new RegExp(`href="/catalogo\\?categoria=botas${and}orden=precio-asc${and}pagina=2"`)
    );
    expect(html).toMatch(
      new RegExp(`data-chunk="/catalogo/mas\\?categoria=botas${and}orden=precio-asc${and}pagina=2"`)
    );
  });
}

function downCases(): void {
  it('con la API caída responde 503 sin cuerpo', async () => {
    const response = await fragment({ list: new Error('API caída') });

    expect(response.status).toBe(503);
    expect(await response.text()).toBe('');
  });
}

function filterCases(): void {
  it('con ?talla=abc pide a la API lo mismo que /catalogo', async () => {
    await fragment({ list: page(products(1)) }, '/catalogo/mas?talla=abc&orden=nada&pagina=-3');
    const chunk = listUrls();
    await catalogPage({ list: page(products(1)) }, '/catalogo?talla=abc&orden=nada&pagina=-3');

    expect(listUrls()).toEqual(chunk);
    expect(chunk[0]).toContain('pageSize=24');
    expect(chunk[0]).not.toContain('sort=');
  });

  it('data-total vale el total del catálogo filtrado, no el de la página', async () => {
    const html = await (
      await fragment(
        { list: page(products(3), { total: 3, pageSize: 24 }) },
        '/catalogo/mas?categoria=botas'
      )
    ).text();

    expect(html).toContain('data-total="3"');
    expect(listUrls()[0]).toContain('category=botas');
  });
}

// Los estilos de las fotos, en el orden del documento: alta (4:5) o baja (1:1).
const shapes = (html: string): string[] =>
  [...html.matchAll(/class="(aspect-\[4\/5\]|aspect-square) overflow-hidden/g)].map((m) =>
    m[1] === 'aspect-square' ? 'short' : 'tall'
  );

function htmlCases(): void {
  it('SF Block of four: 8 productos dan dos bloques de 4 tarjetas, la primera y la cuarta altas', async () => {
    const html = await catalogPage({ list: page(products(8), { pageSize: 24 }) });
    const blocks = html.split('<li class="masonry-block">').slice(1);

    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      expect(shapes(block)).toEqual(['tall', 'short', 'short', 'tall']);
      expect(block).toContain('data-count="4"');
    }
  });

  it('SF Last block incomplete: 2 productos dan un bloque de 2 tarjetas, alta y baja', async () => {
    const html = await catalogPage({ list: page(products(2), { pageSize: 24 }) });

    expect(html.match(/class="masonry-block"/g)).toHaveLength(1);
    expect(html).toContain('data-count="2"');
    expect(shapes(html)).toEqual(['tall', 'short']);
  });
}

function orderCases(): void {
  it('SF Price order: el orden del documento es el que devuelve la API', async () => {
    const html = await catalogPage(
      { list: page(products(8), { pageSize: 24 }) },
      '/catalogo?orden=precio-asc'
    );
    const at = products(8).map((product) => html.indexOf(product.name));

    expect(at.every((index) => index > 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(listUrls()[0]).toContain('sort=price_asc');
  });
}

describe('/catalogo/mas', fragmentCases);
describe('/catalogo/mas: fin de la lista', pastEndCases);
describe('/catalogo/mas: siguiente página', nextLinkCases);
describe('/catalogo/mas: API caída', downCases);
describe('/catalogo/mas: filtros y total', filterCases);
describe('/catalogo: bloques en el HTML del servidor', htmlCases);
describe('/catalogo: orden del documento', orderCases);

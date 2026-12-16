import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { card, page, stubApi, type ApiWorld, withWhatsapp } from '../test/api-stub';
import Catalogo from './catalogo.astro';
import { testLocals } from '../test/locals';

afterEach(() => vi.unstubAllGlobals());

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
const run = async (world: ApiWorld, query = '') => {
  stubApi({ settings: withWhatsapp(), filters: FILTERS, ...world });
  const container = await AstroContainer.create();
  return container.renderToResponse(Catalogo, {
    request: new Request(`https://tienda.test/catalogo${query}`),
    locals: testLocals(),
  });
};
const html = async (world: ApiWorld, query = '') => (await run(world, query)).text();

const taco = {
  size: '36',
  color: 'Rojo',
  sku: 'T-36',
  price: '1349.90',
  availability: 'in_stock',
} as const;

describe('catálogo: tarjetas', () => {
  it('cada tarjeta lleva foto con medidas, nombre, precio en Bs y enlace por slug', async () => {
    const out = await html({
      list: page([card(), card({ slug: 'taco-luna', name: 'Taco Luna', variants: [taco] })]),
    });

    expect(out).toContain('href="/p/bota-andes?talla=38&amp;color=Negro"');
    expect(out).toContain('Bs 1.349,90');
    expect(out).toContain('width="800" height="1000"');
    expect(out).toContain('2 productos');
  });

  it('las dos primeras fotos cargan de inmediato y el resto con carga diferida', async () => {
    const items = ['a', 'b', 'c'].map((slug) => card({ slug, name: slug }));

    const out = await html({ list: page(items) });

    expect(out.match(/loading="eager"/g)).toHaveLength(2);
    expect(out.match(/loading="lazy"/g)).toHaveLength(1);
  });
});

describe('catálogo: la tarjeta es un solo objetivo', () => {
  it('dice qué combinación muestra: color, talla y precio de esa variante', async () => {
    const out = await html({ list: page([card()]) });

    expect(out).toContain('Bs 349,90');
    expect(out).toContain('Negro · Talla 38');
  });

  it('no ofrece tallas ni colores como controles: eso se elige en el detalle', async () => {
    const out = await html({ list: page([card()]) });

    expect(out).not.toContain('aria-label="Tallas"');
    expect(out).not.toContain('aria-label="Colores"');
    expect(out).not.toContain('talla=39');
  });

  it('resume en texto lo disponible y deja fuera lo agotado', async () => {
    const out = await html({ list: page([card()]) });

    expect(out).toContain('Tallas 38, 39');
    expect(out).not.toMatch(/Tallas[^<]*40/);
  });
});

describe('catálogo: resumen de colores y modelo agotado', () => {
  const two = [
    { size: '36', color: 'Rojo', sku: 'R36', price: '305.00', availability: 'in_stock' },
    { size: '36', color: 'Azul marino', sku: 'A36', price: '320.00', availability: 'in_stock' },
  ] as const;

  it('con varios colores lo dice con un número', async () => {
    const out = await html({ list: page([card({ variants: [...two] })]) });

    expect(out).toContain('2 colores');
  });

  it('con todo agotado lleva al detalle sin elegir y no resume nada', async () => {
    const variants = card().variants.map((variant) => ({
      ...variant,
      availability: 'out' as const,
    }));

    const out = await html({ list: page([card({ availability: 'out', variants })]) });

    expect(out).toContain('href="/p/bota-andes"');
    expect(out).not.toContain('Tallas 38');
  });
});

describe('catalog-page (2)', () => {
  it('avisa "Últimas unidades" y "Agotada" con texto', async () => {
    const out = await html({
      list: page([
        card({ slug: 'a', availability: 'low' }),
        card({ slug: 'b', availability: 'out' }),
      ]),
    });

    expect(out).toContain('Últimas unidades');
    expect(out).toContain('Agotada');
  });
});

describe('catálogo: filtros en la URL', () => {
  it('muestra "Filtrar (2)" y un chip por filtro que lo quita con un toque', async () => {
    const out = await html({ list: page([card()]) }, '?categoria=botas&talla=38');

    expect(out).toContain('Filtrar<span data-active-count> (2)</span>');
    expect(out).toContain('aria-label="Quitar el filtro Botas"');
    expect(out).toContain('href="/catalogo?talla=38"');
  });

  it('le pide a la API exactamente esos filtros', async () => {
    await html(
      { list: page([card()]) },
      '?categoria=botas&talla=38&orden=precio-asc&disponibles=1'
    );

    const calls = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map(([url]) =>
      String(url)
    );
    expect(
      calls.some((url) => url.includes('category=botas&size=38&available=1&sort=price_asc'))
    ).toBe(true);
  });
});

describe('catalog-page (3)', () => {
  it('sin resultados lo dice y ofrece quitar los filtros', async () => {
    const out = await html({ list: page([]) }, '?q=zzz');

    expect(out).toContain('No encontramos productos con esos filtros');
    expect(out).toContain('Quitar los filtros');
  });

  it('el formulario funciona sin JavaScript: método GET hacia /catalogo', async () => {
    const out = await html({ list: page([card()]) });

    expect(out).toContain('method="get" action="/catalogo"');
    expect(out).toContain('name="talla"');
  });
});

describe('catálogo: páginas, canónica y fallos', () => {
  it('la paginación conserva los filtros y usa rel prev/next', async () => {
    const out = await html(
      { list: page([card()], { total: 30, page: 2 }) },
      '?categoria=botas&pagina=2'
    );

    expect(out).toContain('rel="prev"');
    expect(out).toContain('href="/catalogo?categoria=botas"');
    expect(out).toMatch(/href="\/catalogo\?categoria=botas&(#38|amp);pagina=3"/);
    expect(out).toContain('Página 2 de 3');
  });

  it('la canónica ignora los filtros y conserva solo la página', async () => {
    const filtered = await html({ list: page([card()]) }, '?categoria=botas&talla=38');
    const second = await html({ list: page([card()], { total: 30, page: 2 }) }, '?pagina=2');

    expect(filtered).toContain('<link rel="canonical" href="https://tienda.test/catalogo">');
    expect(second).toContain('href="https://tienda.test/catalogo?pagina=2"');
  });

  it('si la API no responde responde 503 con un mensaje y un botón para reintentar', async () => {
    const response = await run({ list: new Error('API caída') });

    expect(response.status).toBe(503);
    const out = await response.text();
    expect(out).toContain('No pudimos cargar el catálogo por ahora');
    expect(out).toContain('Reintentar');
  });
});

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => card({ slug: `m${i}`, name: `Modelo ${i}` }));
const SIZE = 24;

// La API de mentira entrega la página que se le pide, con 24 modelos por página.
function paginate(all: ReturnType<typeof many>): void {
  const base = fetch;
  vi.stubGlobal('fetch', (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname !== '/public/catalog') return base(input, init);
    const at = Number(url.searchParams.get('page') ?? '1');
    const items = all.slice((at - 1) * SIZE, at * SIZE);
    return Promise.resolve(
      Response.json(page(items, { total: all.length, page: at, pageSize: SIZE }))
    );
  });
}

const nextOf = (out: string): string | null =>
  (/<a href="([^"]+)" rel="next"/.exec(out)?.[1] ?? null)?.replaceAll('&#38;', '&') ?? null;

async function walk(all: ReturnType<typeof many>): Promise<string[][]> {
  stubApi({ settings: withWhatsapp(), filters: FILTERS });
  paginate(all);
  const container = await AstroContainer.create();
  const pages: string[][] = [];
  for (let href: string | null = '/catalogo'; href;) {
    const out = await (
      await container.renderToResponse(Catalogo, {
        request: new Request(`https://tienda.test${href}`),
        locals: testLocals(),
      })
    ).text();
    pages.push([...out.matchAll(/Modelo \d+/g)].map((match) => match[0]));
    href = nextOf(out);
  }
  return pages;
}

function pagingCases(): void {
  it('SCP Page size: con 30 productos la página trae 24 tarjetas y «Siguiente» a ?pagina=2', async () => {
    const out = await html({ list: page(many(24), { total: 30, pageSize: 24 }) });

    expect(out.match(/<h3/g)).toHaveLength(24);
    expect(nextOf(out)).toBe('/catalogo?pagina=2');
    const calls = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls;
    expect(calls.some(([url]) => String(url).includes('pageSize=24'))).toBe(true);
  });

  it('SF Earlier models: desde la página 2 hay «Ver modelos anteriores» hacia /catalogo', async () => {
    const out = await html(
      { list: page(many(6), { total: 30, page: 2, pageSize: 24 }) },
      '?pagina=2'
    );

    expect(out).toMatch(/<a\s+href="\/catalogo"[^>]*>\s*Ver modelos anteriores/);
  });

  it('la página 1 no ofrece «Ver modelos anteriores»', async () => {
    expect(await html({ list: page(many(2), { total: 30, pageSize: 24 }) })).not.toContain(
      'Ver modelos anteriores'
    );
  });
}

function walkCases(): void {
  it('SF Walk every page: con 50 productos, 3 páginas con las 50 tarjetas una sola vez', async () => {
    const pages = await walk(many(50));

    expect(pages.map((names) => names.length)).toEqual([24, 24, 2]);
    expect(new Set(pages.flat()).size).toBe(50);
  });

  it('la última página no tiene «Siguiente»', async () => {
    const out = await html(
      { list: page(many(2), { total: 50, page: 3, pageSize: 24 }) },
      '?pagina=3'
    );

    expect(nextOf(out)).toBeNull();
  });
}

function serverMarkupCases(): void {
  it('la región de estado y la paginación de respaldo están en el HTML del servidor', async () => {
    const out = await html({ list: page(many(24), { total: 30, pageSize: 24 }) });

    expect(out.match(/role="status"/g)).toHaveLength(2);
    expect(out).toMatch(/<p[^>]*role="status"[^>]*data-status/);
    expect(out).toContain('data-fallback');
    expect(out).toContain('Página 1 de 2');
    expect(out).toContain('data-catalog-more');
    expect(out).toContain('id="catalogo"');
  });

  it('con filtros, el final de la lista ofrece quitarlos', async () => {
    const out = await html(
      { list: page(many(2), { total: 30, pageSize: 24 }) },
      '?categoria=botas'
    );

    expect(out).toContain('Quitar filtros');
  });
}

describe('catálogo: páginas de 24 y modelos anteriores', pagingCases);
describe('catálogo: recorrido por enlaces sin JavaScript', walkCases);
describe('catálogo: marcado de la carga continua', serverMarkupCases);

describe('catálogo: filtros con casillas', () => {
  it('cada grupo es un conjunto de casillas reales con su cantidad, sin desplegables', async () => {
    const out = await html({ list: page([card()]) }, '?talla=38&talla=39&color=negro');

    expect(out).toMatch(/<input[^>]*name="talla"[^>]*value="38"[^>]*checked/);
    expect(out).toContain('Negro (3)');
    expect(out).toContain('Bs 349');
    expect(out).toContain('Solo disponibles (3)');
    expect(out).toContain('Aplicar filtros');
  });
});

describe('catálogo: filtros con casillas (consulta)', () => {
  it('pide la lista y las opciones con los mismos filtros repetidos', async () => {
    await html({ list: page([card()]) }, '?talla=37&talla=36&color=negro&precio=100-130');

    const calls = (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map(([url]) =>
      String(url)
    );
    expect(
      calls.some((url) => url.includes('/filters?size=36&size=37&color=negro&price=100-130'))
    ).toBe(true);
    expect(calls.some((url) => url.includes('/catalog?pageSize=24&size=36&size=37'))).toBe(true);
  });

  it('muestra «Quitar todo» y no indexa la página con varias opciones de un grupo', async () => {
    const out = await html({ list: page([card()]) }, '?talla=36&talla=37');

    expect(out).toContain('Quitar todo');
    expect(out).toContain('<meta name="robots" content="noindex, follow">');
    expect(out).toContain('<link rel="canonical" href="https://tienda.test/catalogo">');
  });
});

describe('catálogo: filtros con casillas (indexado y orden)', () => {
  it('con una sola opción por grupo la página se indexa', async () => {
    expect(await html({ list: page([card()]) }, '?talla=36&categoria=botas')).not.toContain(
      'noindex'
    );
  });

  it('«Ordenar por» y la búsqueda van arriba de los resultados, no en los filtros', async () => {
    const out = await html({ list: page([card()]) }, '?talla=36');

    expect(out).toContain('data-toolbar');
    expect(out.indexOf('data-toolbar')).toBeLessThan(out.indexOf('data-results'));
    expect(out).toContain('Ordenar por');
  });
});

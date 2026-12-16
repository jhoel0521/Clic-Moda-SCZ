import { NO_CRITERIA, type CatalogCriteria } from '../domain/catalog-criteria.js';
import type { PublicListFilter } from '../domain/public-catalog.reader.port.js';
import type { PublicCatalogWorld } from './public-catalog-reader.contract.js';

type Factory = () => Promise<PublicCatalogWorld> | PublicCatalogWorld;

const crit = (over: Partial<CatalogCriteria>): CatalogCriteria => ({ ...NO_CRITERIA, ...over });
const range = (minBs: number, maxBs: number) => ({ minCents: minBs * 100, maxCents: maxBs * 100 });

const listOf = (criteria: CatalogCriteria): PublicListFilter => ({
  ...criteria,
  sort: 'new',
  page: 1,
  pageSize: 48,
});

async function slugsFor(world: PublicCatalogWorld, over: Partial<CatalogCriteria>) {
  const page = await world.reader.list(listOf(crit(over)));
  return page.items.map((item) => item.slug).sort();
}

// Cuatro modelos con variantes de tallas, colores, precios y stock distintos (precios en Bs):
//  botin-a (Botines):    36 negro 100 (5)       · 37 «negro charol» 200 (0)
//  sandalia-b (Sandalias): 36 Negro 150 (0)     · 37 «Azul Marino» 150 (3)
//  sandalia-c (Sandalias): 36 azul 150 (2)      · 38 sin color 90 (1)
//  tacon-d (Tacones):    38 «animal print» 300 (4)
export async function seedFilterCatalog(world: PublicCatalogWorld): Promise<void> {
  const v = (sku: string, size: string, color: string | null, bs: number, available: number) => ({
    ...{ sku, size, color, available },
    priceCents: bs * 100,
  });
  await world.seed({
    ...{ slug: 'botin-a', name: 'Botín Alba', category: 'Botines' },
    variants: [v('A36', '36', 'negro', 100, 5), v('A37', '37', 'negro charol', 200, 0)],
  });
  await world.seed({
    ...{ slug: 'sandalia-b', name: 'Sandalia Brisa', category: 'Sandalias' },
    variants: [v('B36', '36', 'Negro', 150, 0), v('B37', '37', 'Azul Marino', 150, 3)],
  });
  await world.seed({
    ...{ slug: 'sandalia-c', name: 'Sandalia Costa', category: 'Sandalias' },
    variants: [v('C36', '36', 'azul', 150, 2), v('C38', '38', null, 90, 1)],
  });
  await world.seed({
    ...{ slug: 'tacon-d', name: 'Tacón Duna', category: 'Tacones' },
    variants: [v('D38', '38', 'animal print', 300, 4)],
  });
}

function sumCases(make: Factory): void {
  it('dos tallas se suman, dos categorías se suman y entre grupos se cruza', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    expect(await slugsFor(world, { sizes: ['37', '38'] })).toEqual([
      'botin-a',
      'sandalia-b',
      'sandalia-c',
      'tacon-d',
    ]);
    expect(await slugsFor(world, { categorySlugs: ['botines', 'tacones'] })).toEqual([
      'botin-a',
      'tacon-d',
    ]);
    expect(await slugsFor(world, { categorySlugs: ['sandalias'], sizes: ['36', '38'] })).toEqual([
      'sandalia-b',
      'sandalia-c',
    ]);
  });
}

function sameVariantCases(make: Factory): void {
  it('talla + color + disponible se cumplen en la MISMA variante', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    const negro36 = { sizes: ['36'], colorKeys: ['negro'] };
    expect(await slugsFor(world, negro36)).toEqual(['botin-a', 'sandalia-b']);
    expect(await slugsFor(world, { ...negro36, onlyAvailable: true })).toEqual(['botin-a']);
    // sandalia-b tiene un 37 y un negro, pero no un 37 negro.
    expect(await slugsFor(world, { sizes: ['37'], colorKeys: ['negro'] })).toEqual(['botin-a']);
  });

  it('talla + precio y precio + disponible también van en la misma variante', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    expect(await slugsFor(world, { sizes: ['38'], priceRanges: [range(100, 400)] })).toEqual([
      'tacon-d',
    ]);
    expect(await slugsFor(world, { priceRanges: [range(200, 200)], onlyAvailable: true })).toEqual(
      []
    );
    expect(await slugsFor(world, { priceRanges: [range(150, 150)], onlyAvailable: true })).toEqual([
      'sandalia-b',
      'sandalia-c',
    ]);
  });
}

function colorCases(make: Factory): void {
  it('el color compuesto cae en su familia y un valor desconocido no encuentra nada', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    expect(await slugsFor(world, { colorKeys: ['negro'] })).toEqual(['botin-a', 'sandalia-b']);
    expect(await slugsFor(world, { colorKeys: ['azul'] })).toEqual(['sandalia-b', 'sandalia-c']);
    expect(await slugsFor(world, { colorKeys: ['animal-print'] })).toEqual(['tacon-d']);
    expect(await slugsFor(world, { colorKeys: ['no-existe'] })).toEqual([]);
  });

  it('texto y filtros se combinan', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    expect(await slugsFor(world, { text: 'sandalia', sizes: ['38'] })).toEqual(['sandalia-c']);
    expect(await slugsFor(world, { text: 'tacón', sizes: ['36'] })).toEqual([]);
  });
}

async function filtersOf(world: PublicCatalogWorld, over: Partial<CatalogCriteria> = {}) {
  return world.reader.filters(crit(over));
}

type Filters = Awaited<ReturnType<typeof filtersOf>>;

function expectFullOptions(filters: Filters): void {
  expect(filters.total).toBe(4);
  expect(filters.availableCount).toBe(4);
  expectGroupOptions(filters);
  expectColorAndPriceOptions(filters);
}

function expectGroupOptions(filters: Filters): void {
  expect(filters.categories.map((o) => [o.slug, o.count])).toEqual([
    ...[
      ['botines', 1],
      ['sandalias', 2],
      ['tacones', 1],
    ],
  ]);
  expect(filters.sizes.map((o) => [o.size, o.count])).toEqual([
    ['36', 3],
    ['37', 2],
    ['38', 2],
  ]);
}

function expectColorAndPriceOptions(filters: Filters): void {
  expect(filters.colors.map((o) => [o.key, o.name, o.count])).toEqual([
    ...[
      ['azul', 'Azul', 2],
      ['negro', 'Negro', 2],
      ['animal-print', 'Animal print', 1],
    ],
  ]);
  expect(filters.prices.map((o) => [o.minCents, o.count])).toEqual([
    ...[
      [9000, 1],
      [10000, 1],
      [15000, 2],
      [20000, 1],
      [30000, 1],
    ],
  ]);
}

function countCases(make: Factory): void {
  sinFiltrosCase(make);
  ignoreOwnFilterCase(make);
}

function sinFiltrosCase(make: Factory): void {
  it('sin filtros: cuenta modelos, ordena y trae todas las opciones', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    const filters = await filtersOf(world);

    expectFullOptions(filters);
  });
}

function ignoreOwnFilterCase(make: Factory): void {
  it('el conteo de cada grupo ignora su propio filtro y aplica los de los demás', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    const filters = await filtersOf(world, { sizes: ['36'] });

    expect(filters.total).toBe(3);
    expect(filters.sizes.map((o) => o.count)).toEqual([3, 2, 2]);
    expect(filters.categories.map((o) => o.count)).toEqual([1, 2, 0]);
    expect(filters.colors.map((o) => [o.key, o.count])).toEqual([
      ...[
        ['azul', 1],
        ['negro', 2],
        ['animal-print', 0],
      ],
    ]);
  });
}

function zeroCases(make: Factory): void {
  it('una opción sin modelos con los filtros actuales sigue ahí con 0', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    const filters = await filtersOf(world, { categorySlugs: ['tacones'], onlyAvailable: true });

    expect(filters.sizes.map((o) => [o.size, o.count])).toEqual([
      ['36', 0],
      ['37', 0],
      ['38', 1],
    ]);
    expect(filters.availableCount).toBe(1);
    expect(filters.categories.map((o) => o.count)).toEqual([1, 2, 1]);
  });

  it('disponible cuenta en la misma variante que talla y color', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    const filters = await filtersOf(world, { sizes: ['36'], colorKeys: ['negro'] });

    // De los dos negros 36, solo el de botin-a tiene unidades.
    expect([filters.total, filters.availableCount]).toEqual([2, 1]);
  });
}

async function seedHidden(world: PublicCatalogWorld): Promise<void> {
  await world.seed({
    ...{ slug: 'visible', name: 'Visible', category: 'Visibles' },
    variants: [
      { sku: 'V1', size: '40', color: 'rojo', available: 1 },
      { sku: 'V2', size: '41', color: 'verde', active: false },
    ],
  });
  await world.seed({ slug: 'off', category: 'Apagados', active: false });
  await world.seed({ slug: 'cat-off', category: 'Oculta', categoryActive: false });
}

function hiddenCases(make: Factory): void {
  it('variante, producto y categoría inactivos no crean opciones ni cuentan', async () => {
    const world = await make();
    await seedHidden(world);

    const filters = await filtersOf(world);

    expect(filters.total).toBe(1);
    expect(filters.sizes.map((o) => o.size)).toEqual(['40']);
    expect(filters.colors.map((o) => o.key)).toEqual(['rojo']);
    expect(filters.categories.map((o) => o.slug)).toEqual(['visibles']);
  });

  it('un modelo agotado y las variantes sin color: cuenta el modelo pero no crea color', async () => {
    const world = await make();
    await world.seed({ slug: 'sin-stock', variants: [{ sku: 'S1', size: '40', available: 0 }] });

    const filters = await filtersOf(world);

    expect([filters.total, filters.availableCount, filters.colors]).toEqual([1, 0, []]);
    expect(await slugsFor(world, { onlyAvailable: true })).toEqual([]);
  });
}

const COMBINATIONS: Partial<CatalogCriteria>[] = [
  {},
  { sizes: ['36', '37'] },
  { categorySlugs: ['sandalias', 'tacones'] },
  { sizes: ['36'], colorKeys: ['negro'], onlyAvailable: true },
  { sizes: ['37'], colorKeys: ['negro'] },
  { priceRanges: [range(90, 100), range(300, 300)] },
  { categorySlugs: ['sandalias'], colorKeys: ['azul', 'animal-print'], sizes: ['38'] },
  { text: 'sandalia', onlyAvailable: true, priceRanges: [range(150, 160)] },
  { colorKeys: ['no-existe'] },
];

function totalCases(make: Factory): void {
  it('el total de /filters es igual al del listado con los mismos filtros', async () => {
    const world = await make();
    await seedFilterCatalog(world);

    for (const over of COMBINATIONS) {
      const listed = await world.reader.list(listOf(crit(over)));
      const filters = await filtersOf(world, over);
      expect([JSON.stringify(over), filters.total]).toEqual([JSON.stringify(over), listed.total]);
    }
  });
}

function injectionCases(make: Factory): void {
  it('un valor con comillas o SQL es solo texto: no encuentra nada y no rompe', async () => {
    const world = await make();
    await seedFilterCatalog(world);
    const evil = "x'); DROP TABLE products; --";

    const attempt = { categorySlugs: [evil], sizes: [evil], colorKeys: [evil], text: evil };
    for (const over of [attempt, { sizes: ["36' OR '1'='1"] }, { text: "%'_\\" }]) {
      expect(await slugsFor(world, over)).toEqual([]);
      expect((await filtersOf(world, over)).total).toBe(0);
    }
    expect(await slugsFor(world, {})).toHaveLength(4);
  });
}

// Filtros dinámicos de `PublicCatalogReader`: listado y conteos.
export function publicCatalogFiltersContract(label: string, make: Factory): void {
  describe(`PublicCatalogReader filtros dinámicos (${label})`, () => {
    sumCases(make);
    sameVariantCases(make);
    colorCases(make);
    countCases(make);
    zeroCases(make);
    hiddenCases(make);
    totalCases(make);
    injectionCases(make);
  });
}

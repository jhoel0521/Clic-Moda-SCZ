import type { CatalogLookup } from '../application/ports/catalog-lookup.port.js';

// Lo que cada adaptador necesita además del puerto: cambiar las existencias de una variante.
export interface CatalogHarness {
  readonly lookup: CatalogLookup;
  setUnits(sku: string, units: number): Promise<void>;
}
export type CatalogFactory = () => Promise<CatalogHarness>;

const ALLOWED_KEYS = new Set([
  ...['items', 'slug', 'name', 'priceFrom', 'availability', 'variants', 'sku', 'size'],
  ...['color', 'price'],
]);

const keysOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
};

function searchCases(make: CatalogFactory): void {
  it('busca por texto en el nombre y da el precio desde y el estado', async () => {
    const { lookup } = await make();

    const found = await lookup.search('andes', null);

    expect(found).toEqual([
      { slug: 'bota-andes', name: 'Bota Andes', priceFrom: '349.90', availability: 'in_stock' },
    ]);
  });

  it('con talla deja los modelos que la tienen, y sin coincidencias da una lista vacía', async () => {
    const { lookup } = await make();

    expect((await lookup.search('bota', '36')).map((item) => item.slug)).toEqual(['bota-andes']);
    expect(await lookup.search('bota', '40')).toEqual([]);
    expect(await lookup.search('zapato inexistente', null)).toEqual([]);
  });
}

function availabilityCases(make: CatalogFactory): void {
  it('da el estado de cada variante, sin cantidades', async () => {
    const { lookup } = await make();

    const model = await lookup.availability('bota-andes');

    expect(model?.name).toBe('Bota Andes');
    expect(model?.variants.map((variant) => [variant.size, variant.availability])).toEqual([
      ['36', 'in_stock'],
      ['37', 'low'],
      ['38', 'out'],
    ]);
    expect(model?.variants[0]).toMatchObject({
      sku: 'AND-36-NEG',
      color: 'Negro',
      price: '349.90',
    });
  });
}

function privacyCases(make: CatalogFactory): void {
  it('un modelo que no existe da nulo', async () => {
    expect(await (await make()).lookup.availability('no-existe')).toBeNull();
  });

  it('ningún resultado trae id, existencias, teléfono ni nombres', async () => {
    const { lookup } = await make();

    const results = [
      await lookup.search('bota', null),
      await lookup.availability('botin-illimani'),
    ];

    expect(keysOf(results).filter((key) => !ALLOWED_KEYS.has(key))).toEqual([]);
  });
}

function changeCases(make: CatalogFactory): void {
  // ST «Availability changes between two questions»
  it('la segunda lectura ve la salida de stock de la primera', async () => {
    const { lookup, setUnits } = await make();
    const before = await lookup.availability('sandalia-titicaca');

    await setUnits('TIT-36-BEI', 0);
    const after = await lookup.availability('sandalia-titicaca');

    expect(before?.variants.find((v) => v.size === '36')?.availability).toBe('in_stock');
    expect(after?.variants.find((v) => v.size === '36')?.availability).toBe('out');
  });
}

export function catalogLookupContract(label: string, make: CatalogFactory): void {
  describe(`CatalogLookup (${label}): búsqueda`, () => searchCases(make));
  describe(`CatalogLookup (${label}): disponibilidad`, () => availabilityCases(make));
  describe(`CatalogLookup (${label}): privacidad`, () => privacyCases(make));
  describe(`CatalogLookup (${label}): cambios`, () => changeCases(make));
}

import { NO_CRITERIA } from '../domain/catalog-criteria.js';
import type {
  PublicCatalogReader,
  PublicListFilter,
} from '../domain/public-catalog.reader.port.js';

export interface SeedVariantSpec {
  sku: string;
  size?: string;
  color?: string | null;
  priceCents?: number;
  active?: boolean;
  // Unidades disponibles (en mano menos reservadas).
  available?: number;
}

export interface SeedPhotoSpec {
  mediaId: string;
  color?: string | null;
}

// El producto que la prueba siembra; devuelve su id. Sin `variants` lleva una activa.
export interface SeedProductSpec {
  slug: string;
  name?: string;
  // Nombre de la categoría (varios productos pueden compartirla). Si `categoryActive` es false, que sea única.
  category?: string;
  active?: boolean;
  categoryActive?: boolean;
  variants?: SeedVariantSpec[];
  // Fotos en orden (la primera es la principal).
  photos?: SeedPhotoSpec[];
}

export interface PublicCatalogWorld {
  reader: PublicCatalogReader;
  seed(spec: SeedProductSpec): Promise<string>;
}
type Factory = () => Promise<PublicCatalogWorld> | PublicCatalogWorld;

const ALL: PublicListFilter = {
  ...NO_CRITERIA,
  sort: 'new',
  page: 1,
  pageSize: 48,
};

const listedSlugs = async (reader: PublicCatalogReader): Promise<string[]> =>
  (await reader.list(ALL)).items.map((item) => item.slug).sort();

// Un producto de cada clase que NO se publica, más uno publicado.
async function seedMixed(world: PublicCatalogWorld): Promise<void> {
  await world.seed({ slug: 'publicado' });
  await world.seed({ slug: 'inactivo', active: false });
  await world.seed({ slug: 'categoria-inactiva', categoryActive: false });
  await world.seed({ slug: 'sin-variantes-activas', variants: [{ sku: 'SIN-1', active: false }] });
}

function readCases(make: Factory): void {
  it('siembra y encuentra por slug, con su id', async () => {
    const world = await make();
    const id = await world.seed({ slug: 'bota-andes', name: 'Bota Andes' });

    const found = await world.reader.findBySlug('bota-andes');

    expect(found).toMatchObject({ id, slug: 'bota-andes', name: 'Bota Andes' });
    expect(found?.variants).toHaveLength(1);
    expect(await listedSlugs(world.reader)).toEqual(['bota-andes']);
  });

  it('un slug que no existe da null', async () => {
    const world = await make();

    expect(await world.reader.findBySlug('no-existe')).toBeNull();
  });
}

function publishedCases(make: Factory): void {
  it('inactivo, de categoría inactiva o sin variantes activas no salen en findBySlug', async () => {
    const world = await make();
    await seedMixed(world);

    for (const slug of ['inactivo', 'categoria-inactiva', 'sin-variantes-activas']) {
      expect(await world.reader.findBySlug(slug)).toBeNull();
    }
    expect((await world.reader.findBySlug('publicado'))?.slug).toBe('publicado');
  });

  it('inactivo, de categoría inactiva o sin variantes activas no salen en list', async () => {
    const world = await make();
    await seedMixed(world);

    const page = await world.reader.list(ALL);

    expect([page.total, await listedSlugs(world.reader)]).toEqual([1, ['publicado']]);
  });
}

function slugsCases(make: Factory): void {
  it('slugs trae solo los publicados', async () => {
    const world = await make();
    await seedMixed(world);

    const slugs = (await world.reader.slugs()).map((item) => item.slug);

    expect(slugs).toEqual(['publicado']);
  });

  it('la variante inactiva no sale en el producto publicado', async () => {
    const world = await make();
    const variants = [{ sku: 'DOS-A' }, { sku: 'DOS-B', active: false }];
    await world.seed({ slug: 'dos-variantes', variants });

    const found = await world.reader.findBySlug('dos-variantes');

    expect(found?.variants.map((variant) => variant.sku)).toEqual(['DOS-A']);
  });
}

function listByIdsCases(make: Factory): void {
  it('listByIds trae los publicados y omite un inactivo y un id que no existe', async () => {
    const world = await make();
    const published = await world.seed({ slug: 'uno' });
    const second = await world.seed({ slug: 'dos' });
    const inactive = await world.seed({ slug: 'inactivo', active: false });
    const unknown = '0a1b2c3d-0000-4000-8000-000000000001';

    const found = await world.reader.listByIds([published, second, inactive, unknown]);

    expect(found.map((item) => item.slug).sort()).toEqual(['dos', 'uno']);
    expect(found.map((item) => item.id).sort()).toEqual([published, second].sort());
  });
}

function listByIdsEdgeCases(make: Factory): void {
  it('listByIds con una lista vacía da vacío', async () => {
    const world = await make();
    await world.seed({ slug: 'uno' });

    expect(await world.reader.listByIds([])).toEqual([]);
  });

  it('listByIds trae lo mismo que findBySlug para el mismo producto', async () => {
    const world = await make();
    const id = await world.seed({
      slug: 'igual',
      variants: [{ sku: 'IGUAL-1', priceCents: 25000 }],
    });

    const [byId] = await world.reader.listByIds([id]);

    expect(byId).toEqual(await world.reader.findBySlug('igual'));
  });
}

const photoUuid = (n: number): string => `0a1b2c3d-0000-4000-8000-${String(n).padStart(12, '0')}`;

function photoCases(make: Factory): void {
  const [one, two, three] = [1, 2, 3].map(photoUuid);

  it('trae las fotos en orden, cada una con su color o null', async () => {
    const world = await make();
    const photos = [{ mediaId: two, color: 'Negro' }, { mediaId: one }, { mediaId: three }];
    await world.seed({ slug: 'con-fotos', photos });
    await world.seed({ slug: 'sin-fotos' });

    const found = await world.reader.findBySlug('con-fotos');

    expect(found?.photos.map((photo) => [photo.mediaId, photo.color])).toEqual([
      [two, 'Negro'],
      [one, null],
      [three, null],
    ]);
    expect((await world.reader.findBySlug('sin-fotos'))?.photos).toEqual([]);
  });

  it('el listado trae las mismas fotos que findBySlug', async () => {
    const world = await make();
    await world.seed({ slug: 'a', photos: [{ mediaId: one, color: 'Negro' }] });

    const [listed] = (await world.reader.list(ALL)).items;

    expect(listed?.photos).toEqual([{ mediaId: one, color: 'Negro' }]);
    expect(listed).toEqual(await world.reader.findBySlug('a'));
  });
}

// Contrato de `PublicCatalogReader`: lo cumplen el fake y `SqlPublicCatalogReader` con Postgres.
export function publicCatalogReaderContract(label: string, make: Factory): void {
  describe(`PublicCatalogReader (${label})`, () => {
    readCases(make);
    publishedCases(make);
    slugsCases(make);
    listByIdsCases(make);
    listByIdsEdgeCases(make);
    photoCases(make);
  });
}

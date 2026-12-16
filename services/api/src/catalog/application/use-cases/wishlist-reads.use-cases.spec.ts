import { InMemoryPublicCatalogReader } from '../../testing/in-memory-public-catalog.reader.js';
import { FakeMediaReferences } from '../../testing/fake-media-references.js';
import { ListPublicCatalogQuery } from '../dtos/public-catalog.dtos.js';
import { FindPublishedProductIdUseCase } from './find-published-product-id.use-case.js';
import { ListPublicCardsUseCase } from './list-public-cards.use-case.js';
import { ListPublicCatalogUseCase } from './list-public-catalog.use-case.js';

const FIRST_PAGE = new ListPublicCatalogQuery(1, 12, 'new', false);

function setup() {
  const reader = new InMemoryPublicCatalogReader();
  const media = new FakeMediaReferences();
  return {
    reader,
    media,
    find: new FindPublishedProductIdUseCase(reader),
    cards: new ListPublicCardsUseCase(reader, media),
    list: new ListPublicCatalogUseCase(reader, media),
  };
}

describe('FindPublishedProductIdUseCase', () => {
  it('da el id del producto publicado con ese slug', async () => {
    const { reader, find } = setup();
    const id = reader.seed({ slug: 'bota-andes' });

    expect(await find.execute('bota-andes')).toEqual({ productId: id });
  });

  it('un slug que no existe o un producto despublicado dan null', async () => {
    const { reader, find } = setup();
    reader.seed({ slug: 'inactivo', active: false });

    expect(await find.execute('inactivo')).toBeNull();
    expect(await find.execute('no-existe')).toBeNull();
  });
});

describe('ListPublicCardsUseCase', () => {
  it('la tarjeta es igual a la de ListPublicCatalogUseCase para el mismo producto', async () => {
    const { reader, cards, list } = setup();
    const id = reader.seed({ slug: 'bota-andes', variants: [{ sku: 'BA-1', available: 5 }] });

    const byId = (await cards.execute({ productIds: [id] })).get(id);
    const [listed] = (await list.execute(FIRST_PAGE)).items;

    expect(byId).toBeDefined();
    expect(byId).toEqual(listed);
    expect(Object.keys(byId ?? {}).sort()).toEqual(Object.keys(listed ?? {}).sort());
  });
});

describe('ListPublicCardsUseCase, huecos', () => {
  it('un id despublicado o inexistente no está en el mapa', async () => {
    const { reader, cards } = setup();
    const published = reader.seed({ slug: 'uno' });
    const hidden = reader.seed({ slug: 'oculto', active: false });
    const unknown = '0a1b2c3d-0000-4000-8000-000000000001';

    const map = await cards.execute({ productIds: [published, hidden, unknown] });

    expect([...map.keys()]).toEqual([published]);
  });

  it('una lista vacía da un mapa vacío sin pedir fotos', async () => {
    const { media, cards } = setup();

    expect((await cards.execute({ productIds: [] })).size).toBe(0);
    expect(media.calls).toBe(0);
  });

  it('pide las fotos de todas las tarjetas con una sola consulta a medios', async () => {
    const { reader, media, cards } = setup();
    const ids = ['a', 'b', 'c'].map((slug) => reader.seed({ slug }));

    await cards.execute({ productIds: ids });

    expect(media.calls).toBeLessThanOrEqual(1);
  });
});

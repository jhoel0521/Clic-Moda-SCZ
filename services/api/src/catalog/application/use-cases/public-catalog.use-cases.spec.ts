import { ProductNotFoundError } from '../../domain/errors/catalog.errors.js';
import type {
  PublicCatalogReader,
  PublicListFilter,
  PublishedPhoto,
  PublishedProduct,
  PublishedVariant,
} from '../../domain/public-catalog.reader.port.js';
import { Money } from '../../domain/value-objects/money.vo.js';
import { FakeMediaReferences } from '../../testing/fake-media-references.js';
import {
  GetPublicProductQuery,
  ListPublicCatalogQuery,
  ListPublicFiltersQuery,
} from '../dtos/public-catalog.dtos.js';
import { GetPublicProductUseCase } from './get-public-product.use-case.js';
import { ListPublicCatalogUseCase } from './list-public-catalog.use-case.js';
import type { CatalogCriteria } from '../../domain/catalog-criteria.js';
import { ListPublicFiltersUseCase } from './list-public-filters.use-case.js';
import { ListPublishedSlugsUseCase } from './list-published-slugs.use-case.js';

const id = (n: number): string => `0a1b2c3d-0000-4000-8000-${String(n).padStart(12, '0')}`;

const variant = (
  sku: string,
  size: string,
  color: string | null,
  available: number,
  price = '349.90'
): PublishedVariant => ({ sku, size, color, price: Money.ofDecimal(price), available });

const product = (slug: string, over: Partial<PublishedProduct> = {}): PublishedProduct => ({
  id: id(900),
  slug,
  name: `Bota ${slug}`,
  description: 'Cuero',
  categoryName: 'Botas',
  categorySlug: 'botas',
  price: Money.ofDecimal('349.90'),
  photos: [],
  variants: [variant(`${slug}-38`, '38', 'Negro', 10)],
  createdAt: new Date('2026-11-01T00:00:00Z'),
  updatedAt: new Date('2026-11-02T00:00:00Z'),
  ...over,
});

class StubReader implements PublicCatalogReader {
  lastFilter?: PublicListFilter;
  lastCriteria?: CatalogCriteria;
  constructor(private readonly items: PublishedProduct[]) {}

  list(filter: PublicListFilter) {
    this.lastFilter = filter;
    return Promise.resolve({ items: this.items, total: this.items.length });
  }

  findBySlug(slug: string) {
    return Promise.resolve(this.items.find((item) => item.slug === slug) ?? null);
  }

  listByIds(ids: readonly string[]) {
    return Promise.resolve(this.items.filter((item) => ids.includes(item.id)));
  }

  filters(criteria: CatalogCriteria) {
    this.lastCriteria = criteria;
    return Promise.resolve({
      total: 2,
      categories: [{ name: 'Botas', slug: 'botas', count: 2 }],
      sizes: [
        { size: '38', count: 2 },
        { size: '39', count: 1 },
      ],
      colors: [{ key: 'negro', name: 'Negro', count: 2 }],
      prices: [
        { minCents: 0, maxCents: 99_99, count: 1 },
        { minCents: 100_00, maxCents: 100_00, count: 1 },
      ],
      availableCount: 1,
    });
  }

  slugs() {
    return Promise.resolve(
      this.items.map((item) => ({ slug: item.slug, updatedAt: item.updatedAt }))
    );
  }
}

const photos = (...ns: number[]): PublishedPhoto[] =>
  ns.map((n) => ({ mediaId: id(n), color: null }));

const query = (pageSize = 12) => new ListPublicCatalogQuery(1, pageSize, 'new', false);

describe('lectura pública: disponibilidad como estado', () => {
  it('muestra "low" para 1 a 3 unidades y no expone la cantidad', async () => {
    const reader = new StubReader([product('a', { variants: [variant('A', '38', null, 2)] })]);

    const page = await new ListPublicCatalogUseCase(reader, new FakeMediaReferences()).execute(
      query()
    );

    expect(page.items[0]?.availability).toBe('low');
    expect(JSON.stringify(page)).not.toMatch(/available|"2"|onHand|location|reorder/);
  });

  it('el detalle da el estado de cada variante y el del producto (out solo si todas están agotadas)', async () => {
    const variants = [variant('A-38', '38', 'Negro', 0), variant('A-39', '39', 'Negro', 12)];
    const reader = new StubReader([product('a', { variants })]);

    const detail = await new GetPublicProductUseCase(reader, new FakeMediaReferences()).execute(
      new GetPublicProductQuery('a')
    );

    expect(detail.variants.map((v) => v.availability)).toEqual(['out', 'in_stock']);
    expect(detail.availability).toBe('in_stock');
  });
});

describe('lectura pública: precio por variante', () => {
  const mixed = [
    variant('A-36-ROJ', '36', 'Rojo', 5, '305'),
    variant('A-37-ROJ', '37', 'Rojo', 5, '350'),
  ];

  it('cada variante lleva su precio y la tarjeta marca que varía, con el menor como "desde"', async () => {
    const reader = new StubReader([
      product('a', { price: Money.ofDecimal('305'), variants: mixed }),
    ]);

    const detail = await new GetPublicProductUseCase(reader, new FakeMediaReferences()).execute(
      new GetPublicProductQuery('a')
    );

    expect(detail.variants.map((v) => v.price)).toEqual(['305.00', '350.00']);
    expect([detail.price, detail.priceVaries]).toEqual(['305.00', true]);
  });

  it('con el mismo precio en todas las variantes no marca que varía', async () => {
    const reader = new StubReader([product('a')]);

    const page = await new ListPublicCatalogUseCase(reader, new FakeMediaReferences()).execute(
      query()
    );

    expect(page.items[0]?.priceVaries).toBe(false);
    expect(page.items[0]?.variants.map((v) => v.size)).toEqual(['38']);
  });
});

describe('lectura pública: fotos sin N+1', () => {
  it('resuelve las fotos de TODA la página con una sola consulta a medios', async () => {
    const media = new FakeMediaReferences()
      .add({ id: id(1), revision: 2, alt: 'Frente' })
      .add({ id: id(2), revision: 1, alt: 'Lado' })
      .add({ id: id(3), revision: 1, alt: 'Atrás' });
    const reader = new StubReader([
      product('a', { photos: photos(1, 2) }),
      product('b', { photos: photos(3) }),
      product('c', { photos: [] }),
    ]);

    const page = await new ListPublicCatalogUseCase(reader, media).execute(query());

    expect(media.calls).toBe(1);
    expect(page.items.map((item) => item.photo?.alt ?? null)).toEqual(['Frente', 'Atrás', null]);
    expect(page.items[0]?.photo).toEqual({
      alt: 'Frente',
      card: `/m/${id(1)}/card-2.webp`,
      thumb: `/m/${id(1)}/thumb-2.webp`,
      link: `/m/${id(1)}/link-2.jpg`,
      color: null,
    });
  });
});

describe('lectura pública: imagen borrada', () => {
  it('una imagen borrada se omite y la siguiente pasa a ser la principal', async () => {
    const media = new FakeMediaReferences().add({ id: id(2), revision: 1, alt: 'Lado' });
    const reader = new StubReader([product('a', { photos: photos(1, 2) })]);

    const detail = await new GetPublicProductUseCase(reader, media).execute(
      new GetPublicProductQuery('a')
    );

    expect(detail.photos.map((photo) => photo.alt)).toEqual(['Lado']);
  });
});

describe('lectura pública: límites y 404', () => {
  it('acota el tamaño de página a 48', async () => {
    const reader = new StubReader([product('a')]);

    const page = await new ListPublicCatalogUseCase(reader, new FakeMediaReferences()).execute(
      query(500)
    );

    expect([page.pageSize, reader.lastFilter?.pageSize]).toEqual([48, 48]);
  });

  it('un slug que no existe da 404 (ProductNotFoundError)', async () => {
    const useCase = new GetPublicProductUseCase(new StubReader([]), new FakeMediaReferences());

    await expect(useCase.execute(new GetPublicProductQuery('no-existe'))).rejects.toThrow(
      ProductNotFoundError
    );
  });
});

describe('lectura pública: filtros y slugs', () => {
  it('filtros y slugs pasan tal cual, con fechas en ISO', async () => {
    const reader = new StubReader([product('a')]);

    const filters = await new ListPublicFiltersUseCase(reader).execute(
      new ListPublicFiltersQuery()
    );

    expect(filters.sizes.map((option) => option.size)).toEqual(['38', '39']);
    expect(filters.prices).toEqual([
      { min: '0.00', max: '99.99', count: 1 },
      { min: '100.00', max: '100.00', count: 1 },
    ]);
    expect(await new ListPublishedSlugsUseCase(reader).execute()).toEqual([
      { slug: 'a', updatedAt: '2026-11-02T00:00:00.000Z' },
    ]);
  });
});

describe('PC «Detail with colors»', () => {
  it('cada foto del detalle trae su color y la que vale para todos trae null', async () => {
    const media = new FakeMediaReferences()
      .add({ id: id(1), revision: 1, alt: 'Negra' })
      .add({ id: id(2), revision: 1, alt: 'De todos' });
    const photos: PublishedPhoto[] = [
      { mediaId: id(1), color: 'Negro' },
      { mediaId: id(2), color: null },
    ];
    const reader = new StubReader([product('a', { photos })]);

    const detail = await new GetPublicProductUseCase(reader, media).execute(
      new GetPublicProductQuery('a')
    );

    expect(detail.photos.map((photo) => photo.color)).toEqual(['Negro', null]);
  });
});

const colorMedia = () =>
  new FakeMediaReferences()
    .add({ id: id(1), revision: 1, alt: 'Vino' })
    .add({ id: id(2), revision: 1, alt: 'Negro charol' });

const colorQuery = (...keys: string[]) =>
  new ListPublicCatalogQuery(1, 12, 'new', false, [], [], undefined, keys);

// El nombre de la foto que trae la tarjeta de un modelo con esas fotos, al filtrar por esos colores.
async function cardAlt(photos: PublishedPhoto[], ...keys: string[]): Promise<string | undefined> {
  const reader = new StubReader([product('a', { photos })]);
  const page = await new ListPublicCatalogUseCase(reader, colorMedia()).execute(
    colorQuery(...keys)
  );
  return page.items[0]?.photo?.alt;
}

const vino: PublishedPhoto = { mediaId: id(1), color: 'Vino' };
const charol: PublishedPhoto = { mediaId: id(2), color: 'Negro charol' };

describe('PC «Filter by black»', () => {
  it('filtrado por negro, la tarjeta trae la foto «Negro charol» y no la principal', async () => {
    expect(await cardAlt([vino, charol], 'negro')).toBe('Negro charol');
  });

  it('sin filtro de color la tarjeta trae la principal', async () => {
    expect(await cardAlt([vino, charol])).toBe('Vino');
  });

  it('una foto sin color no cuenta como de la familia pedida', async () => {
    const sinColor = { mediaId: id(1), color: null };

    expect(await cardAlt([sinColor, { ...charol, color: 'Negro' }], 'negro')).toBe('Negro charol');
  });
});

describe('PC «No photo of the filtered color»', () => {
  it('si ninguna foto es de esa familia, la tarjeta trae la principal', async () => {
    expect(await cardAlt([vino], 'negro')).toBe('Vino');
  });
});

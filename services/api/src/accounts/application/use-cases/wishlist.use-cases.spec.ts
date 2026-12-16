import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { ProductNotPublishedError } from '../../domain/errors/account.errors.js';
import { FakeWishlistProducts } from '../../testing/fake-wishlist-products.js';
import { InMemoryWishlist } from '../../testing/in-memory-wishlist.js';
import { IsSavedUseCase } from './is-saved.use-case.js';
import { ListWishlistUseCase } from './list-wishlist.use-case.js';
import { RemoveFromWishlistUseCase } from './remove-from-wishlist.use-case.js';
import { SaveToWishlistUseCase, WISHLIST_FULL_MESSAGE } from './save-to-wishlist.use-case.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';

function build() {
  const wishlist = new InMemoryWishlist();
  const products = new FakeWishlistProducts();
  const clock = new FakeClock();
  const save = (slug: string) => {
    clock.advance(1000);
    return new SaveToWishlistUseCase(wishlist, products, clock).execute({
      accountId: ACCOUNT,
      slug,
    });
  };
  return {
    wishlist,
    products,
    save,
    remove: new RemoveFromWishlistUseCase(wishlist, products),
    isSaved: new IsSavedUseCase(wishlist, products),
    list: new ListWishlistUseCase(wishlist, products),
  };
}

const slugsOf = async (list: ListWishlistUseCase): Promise<string[]> =>
  (await list.execute({ accountId: ACCOUNT })).items.map((card) => card.slug);

function saveCases(): void {
  // WL «Save a product»
  it('guarda un producto publicado', async () => {
    const { save, products, wishlist } = build();
    products.seedProduct({ slug: 'sandalia-mia', published: true });

    expect(await save('sandalia-mia')).toEqual({ saved: true });
    expect(await wishlist.count(ACCOUNT)).toBe(1);
  });

  // WL «Save twice»
  it('guardar dos veces deja un solo producto', async () => {
    const { save, products, wishlist } = build();
    products.seedProduct({ slug: 'sandalia-mia', published: true });

    await save('sandalia-mia');
    await save('sandalia-mia');

    expect(await wishlist.count(ACCOUNT)).toBe(1);
  });

  // WL «Unpublished product»
  it('un producto no publicado o inexistente da ProductNotPublishedError', async () => {
    const { save, products } = build();
    products.seedProduct({ slug: 'oculta', published: false });

    await expect(save('oculta')).rejects.toBeInstanceOf(ProductNotPublishedError);
    await expect(save('no-existe')).rejects.toBeInstanceOf(ProductNotPublishedError);
  });
}

async function fillList(build_: ReturnType<typeof build>, total: number, hiddenAt?: number) {
  for (let i = 0; i < total; i++) {
    build_.products.seedProduct({ slug: `p-${i}`, published: true });
    await build_.save(`p-${i}`);
  }
  if (hiddenAt !== undefined) {
    const id = await build_.products.publishedIdBySlug(`p-${hiddenAt}`);
    build_.products.setPublished(id as string, false);
  }
  build_.products.seedProduct({ slug: 'nuevo', published: true });
}

function limitCases(): void {
  // WL «Full list»
  it('con 100 publicados, guardar otro da 422 en slug', async () => {
    const world = build();
    await fillList(world, 100);

    const attempt = world.save('nuevo');

    await expect(attempt).rejects.toBeInstanceOf(FieldValidationError);
    await expect(attempt).rejects.toMatchObject({
      issues: [{ field: 'slug', message: WISHLIST_FULL_MESSAGE }],
    });
  });

  // WL «Full list with an unpublished product»
  it('con 100 guardados y uno despublicado, guardar otro vale', async () => {
    const world = build();
    await fillList(world, 100, 3);

    await expect(world.save('nuevo')).resolves.toEqual({ saved: true });
  });
}

function readCases(): void {
  // WL «Remove twice»
  it('quitar dos veces y quitar uno desconocido no falla', async () => {
    const { save, remove, products, wishlist } = build();
    products.seedProduct({ slug: 'sandalia-mia', published: true });
    await save('sandalia-mia');

    await remove.execute({ accountId: ACCOUNT, slug: 'sandalia-mia' });
    await remove.execute({ accountId: ACCOUNT, slug: 'sandalia-mia' });
    await remove.execute({ accountId: ACCOUNT, slug: 'no-existe' });

    expect(await wishlist.count(ACCOUNT)).toBe(0);
  });

  // WL «Saved product» y WL «Not saved or unknown»
  it('isSaved dice true, false y false para un slug desconocido', async () => {
    const { save, isSaved, products } = build();
    products.seedProduct({ slug: 'guardada', published: true });
    products.seedProduct({ slug: 'libre', published: true });
    await save('guardada');
    const ask = async (slug: string) => (await isSaved.execute({ accountId: ACCOUNT, slug })).saved;

    expect([await ask('guardada'), await ask('libre'), await ask('no-existe')]).toEqual([
      true,
      false,
      false,
    ]);
  });
}

function listCases(): void {
  // WL «Newest first»
  it('la lista trae del último guardado al primero y pide las tarjetas una vez', async () => {
    const { save, list, products } = build();
    for (const slug of ['a', 'b', 'c']) {
      products.seedProduct({ slug, published: true });
      await save(slug);
    }
    products.cardsCalls = 0;

    expect(await slugsOf(list)).toEqual(['c', 'b', 'a']);
    expect(products.cardsCalls).toBe(1);
  });

  // WL «Product unpublished after saving»
  it('un despublicado no sale y vuelve cuando se publica otra vez', async () => {
    const { save, list, products } = build();
    const id = products.seedProduct({ slug: 'cambia', published: true });
    await save('cambia');

    products.setPublished(id, false);
    expect(await slugsOf(list)).toEqual([]);
    products.setPublished(id, true);
    expect(await slugsOf(list)).toEqual(['cambia']);
  });
}

describe('lista de deseos', () => {
  saveCases();
  limitCases();
  readCases();
  listCases();
});

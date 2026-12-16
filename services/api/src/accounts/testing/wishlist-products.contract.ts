import type { WishlistProductsPort } from '../application/ports/wishlist-products.port.js';

export interface WishlistProductsHarness {
  port: WishlistProductsPort;
  seedProduct: (input: { slug: string; published: boolean }) => Promise<string>;
  setPublished: (id: string, value: boolean) => Promise<void>;
}

type Factory = () => Promise<WishlistProductsHarness> | WishlistProductsHarness;

function resolveCases(make: Factory): void {
  it('siembra y resuelve un publicado', async () => {
    const { port, seedProduct } = await make();
    const id = await seedProduct({ slug: 'sandalia-mia', published: true });

    expect(await port.publishedIdBySlug('sandalia-mia')).toBe(id);
  });

  it('un despublicado y un slug que no existe dan null', async () => {
    const { port, seedProduct } = await make();
    await seedProduct({ slug: 'oculta', published: false });

    expect(await port.publishedIdBySlug('oculta')).toBeNull();
    expect(await port.publishedIdBySlug('no-existe')).toBeNull();
  });
}

function cardCases(make: Factory): void {
  it('cards trae el slug de cada tarjeta y no trae los despublicados', async () => {
    const { port, seedProduct } = await make();
    const shown = await seedProduct({ slug: 'a-visible', published: true });
    const hidden = await seedProduct({ slug: 'b-oculta', published: false });

    const cards = await port.cards([shown, hidden]);

    expect([...cards.keys()]).toEqual([shown]);
    expect(cards.get(shown)?.slug).toBe('a-visible');
  });

  it('una lista vacía da un mapa vacío y un producto despublicado después sale', async () => {
    const { port, seedProduct, setPublished } = await make();
    const id = await seedProduct({ slug: 'cambia', published: true });
    await setPublished(id, false);

    expect((await port.cards([])).size).toBe(0);
    expect((await port.cards([id])).size).toBe(0);
  });
}

// Contrato del puerto WishlistProductsPort: lo cumplen el fake y el adaptador sobre `catalog`.
export function wishlistProductsContract(label: string, make: Factory): void {
  describe(`WishlistProductsPort (${label})`, () => {
    resolveCases(make);
    cardCases(make);
  });
}

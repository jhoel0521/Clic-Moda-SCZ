import { randomUUID } from 'node:crypto';
import type {
  WishlistCard,
  WishlistProductsPort,
} from '../application/ports/wishlist-products.port.js';

interface Product {
  id: string;
  slug: string;
  published: boolean;
}

export class FakeWishlistProducts implements WishlistProductsPort {
  private readonly products = new Map<string, Product>();
  // Cuántas veces se pidieron tarjetas: las pruebas comprueban que es una vez por lista.
  cardsCalls = 0;

  seedProduct(input: { slug: string; published: boolean }): string {
    const id = randomUUID();
    this.products.set(id, { id, ...input });
    return id;
  }

  setPublished(id: string, published: boolean): void {
    const product = this.products.get(id);
    if (product) product.published = published;
  }

  async publishedIdBySlug(slug: string): Promise<string | null> {
    const found = [...this.products.values()].find((p) => p.slug === slug && p.published);
    return found?.id ?? null;
  }

  async cards(ids: readonly string[]): Promise<Map<string, WishlistCard>> {
    this.cardsCalls += 1;
    const cards = new Map<string, WishlistCard>();
    for (const id of ids) {
      const product = this.products.get(id);
      if (product?.published) cards.set(id, { slug: product.slug, name: product.slug });
    }
    return cards;
  }
}

import { Injectable } from '@nestjs/common';
import { FindPublishedProductIdUseCase } from '../../../catalog/application/use-cases/find-published-product-id.use-case.js';
import { ListPublicCardsUseCase } from '../../../catalog/application/use-cases/list-public-cards.use-case.js';
import type {
  WishlistCard,
  WishlistProductsPort,
} from '../../application/ports/wishlist-products.port.js';

// Adaptador del puerto sobre dos casos de uso de `catalog` (D13): `accounts` solo llega a `catalog`
// por casos de uso y reenvía la tarjeta tal cual la arma el catálogo público.
@Injectable()
export class CatalogWishlistProducts implements WishlistProductsPort {
  constructor(
    private readonly findPublishedId: FindPublishedProductIdUseCase,
    private readonly listCards: ListPublicCardsUseCase
  ) {}

  async publishedIdBySlug(slug: string): Promise<string | null> {
    const found = await this.findPublishedId.execute(slug);
    return found?.productId ?? null;
  }

  async cards(ids: readonly string[]): Promise<Map<string, WishlistCard>> {
    const cards = await this.listCards.execute({ productIds: ids });
    return new Map([...cards].map(([id, card]) => [id, { ...card }]));
  }
}

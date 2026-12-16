import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  WISHLIST_REPOSITORY,
  type WishlistRepository,
} from '../../domain/wishlist.repository.port.js';
import {
  WISHLIST_PRODUCTS,
  type WishlistCard,
  type WishlistProductsPort,
} from '../ports/wishlist-products.port.js';

// La lista, del último guardado al primero, como tarjetas de catálogo. Los despublicados no salen
// pero siguen guardados. Pide las tarjetas de todos los ids en UNA llamada.
@Injectable()
export class ListWishlistUseCase implements UseCase<
  { accountId: string },
  { items: WishlistCard[] }
> {
  constructor(
    @Inject(WISHLIST_REPOSITORY) private readonly wishlist: WishlistRepository,
    @Inject(WISHLIST_PRODUCTS) private readonly products: WishlistProductsPort
  ) {}

  async execute(input: { accountId: string }): Promise<{ items: WishlistCard[] }> {
    const ids = await this.wishlist.list(input.accountId);
    const cards = await this.products.cards(ids);
    const items = ids.flatMap((id) => cards.get(id) ?? []);
    return { items };
  }
}

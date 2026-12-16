import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  WISHLIST_REPOSITORY,
  type WishlistRepository,
} from '../../domain/wishlist.repository.port.js';
import { WISHLIST_PRODUCTS, type WishlistProductsPort } from '../ports/wishlist-products.port.js';

// Quita un producto; uno que no está, que no existe o que no está publicado no cambia nada.
@Injectable()
export class RemoveFromWishlistUseCase implements UseCase<
  { accountId: string; slug: string },
  void
> {
  constructor(
    @Inject(WISHLIST_REPOSITORY) private readonly wishlist: WishlistRepository,
    @Inject(WISHLIST_PRODUCTS) private readonly products: WishlistProductsPort
  ) {}

  async execute(input: { accountId: string; slug: string }): Promise<void> {
    const productId = await this.products.publishedIdBySlug(input.slug);
    if (productId) await this.wishlist.remove(input.accountId, productId);
  }
}

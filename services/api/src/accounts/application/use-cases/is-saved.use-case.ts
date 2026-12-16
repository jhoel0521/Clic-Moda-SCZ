import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  WISHLIST_REPOSITORY,
  type WishlistRepository,
} from '../../domain/wishlist.repository.port.js';
import { WISHLIST_PRODUCTS, type WishlistProductsPort } from '../ports/wishlist-products.port.js';

// ¿Está guardado? Un `slug` que no existe o no está publicado responde `{ saved: false }`.
@Injectable()
export class IsSavedUseCase implements UseCase<
  { accountId: string; slug: string },
  { saved: boolean }
> {
  constructor(
    @Inject(WISHLIST_REPOSITORY) private readonly wishlist: WishlistRepository,
    @Inject(WISHLIST_PRODUCTS) private readonly products: WishlistProductsPort
  ) {}

  async execute(input: { accountId: string; slug: string }): Promise<{ saved: boolean }> {
    const productId = await this.products.publishedIdBySlug(input.slug);
    return { saved: productId ? await this.wishlist.has(input.accountId, productId) : false };
  }
}

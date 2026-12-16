import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ProductNotPublishedError } from '../../domain/errors/account.errors.js';
import {
  WISHLIST_REPOSITORY,
  type WishlistRepository,
} from '../../domain/wishlist.repository.port.js';
import { WISHLIST_PRODUCTS, type WishlistProductsPort } from '../ports/wishlist-products.port.js';

// Tope de productos publicados en la lista.
export const WISHLIST_LIMIT = 100;

export const WISHLIST_FULL_MESSAGE = `Tu lista llegó a ${WISHLIST_LIMIT} productos. Quita alguno para guardar otro`;

@Injectable()
export class SaveToWishlistUseCase implements UseCase<
  { accountId: string; slug: string },
  { saved: true }
> {
  constructor(
    @Inject(WISHLIST_REPOSITORY) private readonly wishlist: WishlistRepository,
    @Inject(WISHLIST_PRODUCTS) private readonly products: WishlistProductsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(input: { accountId: string; slug: string }): Promise<{ saved: true }> {
    const productId = await this.products.publishedIdBySlug(input.slug);
    if (!productId) throw new ProductNotPublishedError();
    if (!(await this.wishlist.has(input.accountId, productId))) {
      await this.assertRoom(input.accountId);
      await this.wishlist.add(input.accountId, productId, this.clock.now());
    }
    return { saved: true };
  }

  // El tope cuenta solo los publicados: un despublicado guardado no ocupa lugar.
  private async assertRoom(accountId: string): Promise<void> {
    if ((await this.wishlist.count(accountId)) < WISHLIST_LIMIT) return;
    const cards = await this.products.cards(await this.wishlist.list(accountId));
    if (cards.size >= WISHLIST_LIMIT) {
      throw new FieldValidationError([{ field: 'slug', message: WISHLIST_FULL_MESSAGE }]);
    }
  }
}

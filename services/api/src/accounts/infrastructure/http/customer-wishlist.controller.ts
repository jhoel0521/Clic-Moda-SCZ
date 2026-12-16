import { CurrentUser } from '@nestjs/authentication';
import { Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import {
  CustomerRoute,
  type CustomerPrincipal,
} from '../../../shared/infrastructure/auth/customer-session.js';
import { IsSavedUseCase } from '../../application/use-cases/is-saved.use-case.js';
import { ListWishlistUseCase } from '../../application/use-cases/list-wishlist.use-case.js';
import { RemoveFromWishlistUseCase } from '../../application/use-cases/remove-from-wishlist.use-case.js';
import { SaveToWishlistUseCase } from '../../application/use-cases/save-to-wishlist.use-case.js';
import type { WishlistCard } from '../../application/ports/wishlist-products.port.js';
import { NoStore } from './no-store.decorator.js';

// La lista de deseos de la cuenta (D13): se guarda y se pregunta por el `slug` del producto.
@CustomerRoute()
@Controller('customer/wishlist')
export class CustomerWishlistController {
  constructor(
    private readonly list: ListWishlistUseCase,
    private readonly isSaved: IsSavedUseCase,
    private readonly save: SaveToWishlistUseCase,
    private readonly remove: RemoveFromWishlistUseCase
  ) {}

  @NoStore()
  @Get()
  items(@CurrentUser() user: CustomerPrincipal): Promise<{ items: WishlistCard[] }> {
    return this.list.execute({ accountId: user.id });
  }

  @NoStore()
  @Get(':slug')
  saved(
    @Param('slug') slug: string,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<{ saved: boolean }> {
    return this.isSaved.execute({ accountId: user.id, slug });
  }

  @NoStore()
  @Put(':slug')
  add(
    @Param('slug') slug: string,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<{ saved: true }> {
    return this.save.execute({ accountId: user.id, slug });
  }

  @NoStore()
  @HttpCode(204)
  @Delete(':slug')
  async delete(@Param('slug') slug: string, @CurrentUser() user: CustomerPrincipal): Promise<void> {
    await this.remove.execute({ accountId: user.id, slug });
  }
}

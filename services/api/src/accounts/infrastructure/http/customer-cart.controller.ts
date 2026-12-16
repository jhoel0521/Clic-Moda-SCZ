import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  CustomerRoute,
  type CustomerPrincipal,
} from '../../../shared/infrastructure/auth/customer-session.js';
import type { SavedCartResult } from '../../application/dtos/account.dtos.js';
import { GetSavedCartUseCase } from '../../application/use-cases/get-saved-cart.use-case.js';
import { ReplaceSavedCartUseCase } from '../../application/use-cases/replace-saved-cart.use-case.js';
import { type CartDto, cartSchema } from './customer-cart.schemas.js';
import { NoStore } from './no-store.decorator.js';

// El carrito guardado de la cuenta (D14): un solo carrito que se lee y se reemplaza entero.
@CustomerRoute()
@Controller('customer/cart')
export class CustomerCartController {
  constructor(
    private readonly getCart: GetSavedCartUseCase,
    private readonly replaceCart: ReplaceSavedCartUseCase
  ) {}

  @NoStore()
  @Get()
  read(@CurrentUser() user: CustomerPrincipal): Promise<SavedCartResult> {
    return this.getCart.execute({ accountId: user.id });
  }

  @NoStore()
  @Put()
  replace(
    @Body({ schema: cartSchema }) body: CartDto,
    @CurrentUser() user: CustomerPrincipal
  ): Promise<SavedCartResult> {
    return this.replaceCart.execute({ accountId: user.id, lines: body.lines });
  }
}

import { Controller, Get, Param } from '@nestjs/common';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import { ReadCartUseCase } from '../../application/use-cases/read-cart.use-case.js';
import { type CartReadResponseDto, toCartReadResponse } from './carts.dto.js';

// Lectura de un código para el personal (D9): leer no lo consume.
@Controller('carts')
export class CartsController {
  constructor(private readonly readCart: ReadCartUseCase) {}

  @Roles('ATENCION', 'GERENTE')
  @Get(':code')
  async read(@Param('code') code: string): Promise<CartReadResponseDto> {
    return toCartReadResponse(await this.readCart.execute(code));
  }
}

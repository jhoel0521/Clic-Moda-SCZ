import { Public } from '@nestjs/authentication';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import type { IssueCartResult } from '../../application/dtos/cart.dtos.js';
import { IssueCartUseCase } from '../../application/use-cases/issue-cart.use-case.js';
import { CartIssueThrottlerGuard } from './cart-issue-throttler.guard.js';
import { type IssueCartDto, issueCartSchema, toIssueCartCommand } from './carts.dto.js';

// Emisión pública de códigos de carrito (D9): sin sesión y con límite por IP de la clienta.
@Controller('public/carts')
export class PublicCartsController {
  constructor(private readonly issueCart: IssueCartUseCase) {}

  @Public()
  @UseGuards(CartIssueThrottlerGuard)
  @Post()
  issue(@Body({ schema: issueCartSchema }) body: IssueCartDto): Promise<IssueCartResult> {
    return this.issueCart.execute(toIssueCartCommand(body));
  }
}

import { Public } from '@nestjs/authentication';
import { Controller, Get, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendCacheableJson } from '../../../shared/infrastructure/http/cacheable-json.js';
import { GetCheckoutRulesUseCase } from '../../application/use-cases/get-checkout-rules.use-case.js';

// Las reglas de compra para la tienda, sin sesión (D6): con `ETag` y la caché pública de 15 s.
@Controller('public/checkout-rules')
export class PublicCheckoutRulesController {
  constructor(private readonly rules: GetCheckoutRulesUseCase) {}

  @Public()
  @Get()
  async read(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendCacheableJson(req, res, await this.rules.execute());
  }
}

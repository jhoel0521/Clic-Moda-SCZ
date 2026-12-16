import { Public } from '@nestjs/authentication';
import { Controller, Get, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { sendCacheableJson } from '../../../shared/infrastructure/http/cacheable-json.js';
import { GetPrivacyTermsUseCase } from '../../application/use-cases/get-privacy-terms.use-case.js';

// Los plazos de borrado para `/privacidad`, sin sesión (D9): con `ETag` y la caché pública de 15 s.
@Controller('public/privacy-terms')
export class PrivacyTermsController {
  constructor(private readonly terms: GetPrivacyTermsUseCase) {}

  @Public()
  @Get()
  async read(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendCacheableJson(req, res, await this.terms.execute());
  }
}

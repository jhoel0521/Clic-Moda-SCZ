import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../shared/infrastructure/config/env.schema.js';
import { NoStore } from './no-store.decorator.js';

// Lo que la tienda necesita saber antes de pintar «Entrar con Google» (D9): si está configurado.
@Public()
@Controller('public/account-options')
export class PublicAccountOptionsController {
  constructor(private readonly config: ConfigService<Env, true>) {}

  @NoStore()
  @Get()
  options(): { google: boolean } {
    const id = this.config.get('GOOGLE_CLIENT_ID', { infer: true });
    const secret = this.config.get('GOOGLE_CLIENT_SECRET', { infer: true });
    return { google: Boolean(id && secret) };
  }
}

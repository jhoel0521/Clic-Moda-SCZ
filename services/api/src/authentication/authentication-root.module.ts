import { AuthenticationModule } from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { buildCustomerAuthenticationOptions } from '../accounts/infrastructure/external/customer-authentication.options.js';
import { buildStaffAuthenticationOptions } from '../identity/infrastructure/external/authentication.options.js';
import { CLOCK, type ClockPort } from '../shared/application/clock.port.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';

// Raíz de composición del paquete de autenticación: junta las opciones del personal y las de las
// clientas (D6). Cada contexto registra sus propios almacenes desde su módulo.
@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      imports: [ClockModule],
      inject: [ConfigService, CLOCK],
      useFactory: (config: ConfigService<Env, true>, clock: ClockPort) => ({
        ...buildStaffAuthenticationOptions({
          jwtKey: config.get('AUTH_JWT_KEY', { infer: true }),
          issuer: config.get('AUTH_JWT_ISSUER', { infer: true }),
          audience: config.get('AUTH_JWT_AUDIENCE', { infer: true }),
          scryptLogN: config.get('AUTH_SCRYPT_LOG_N', { infer: true }),
        }),
        ...buildCustomerAuthenticationOptions(
          {
            shopPublicUrl: config.get('SHOP_PUBLIC_URL', { infer: true }),
            googleClientId: config.get('GOOGLE_CLIENT_ID', { infer: true }),
            googleClientSecret: config.get('GOOGLE_CLIENT_SECRET', { infer: true }),
            googleIssuer: config.get('GOOGLE_ISSUER', { infer: true }),
          },
          clock
        ),
      }),
    }),
  ],
})
export class AuthenticationRootModule {}

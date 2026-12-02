import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule, type ThrottlerOptions } from '@nestjs/throttler';
import type { Env } from '../config/env.schema.js';

// Nombres de los throttlers: cada guard cuenta solo el suyo (D9 «Límite por IP»).
export const LOGIN_THROTTLER_NAME = 'login';
export const CART_ISSUE_THROTTLER_NAME = 'cart-issue';

// Límite de intentos de inicio de sesión: 5 por correo en 15 minutos, sea cual sea el resultado
// (incluso con la contraseña correcta). Otros correos no se ven afectados.
export const LOGIN_ATTEMPTS_LIMIT = 5;
export const LOGIN_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;

export const LOGIN_THROTTLER: ThrottlerOptions = {
  name: LOGIN_THROTTLER_NAME,
  ttl: LOGIN_ATTEMPTS_WINDOW_MS,
  limit: LOGIN_ATTEMPTS_LIMIT,
};

// Un solo registro de `@nestjs/throttler` con los dos throttlers con nombre. Es global para que los
// guards de las rutas de cualquier contexto encuentren sus opciones y su almacén en memoria.
@Global()
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ThrottlerOptions[] => [
        LOGIN_THROTTLER,
        {
          name: CART_ISSUE_THROTTLER_NAME,
          ttl: config.get('CART_ISSUE_WINDOW_SECONDS', { infer: true }) * 1000,
          limit: config.get('CART_ISSUE_LIMIT', { infer: true }),
        },
      ],
    }),
  ],
  exports: [ThrottlerModule],
})
export class ThrottlingModule {}

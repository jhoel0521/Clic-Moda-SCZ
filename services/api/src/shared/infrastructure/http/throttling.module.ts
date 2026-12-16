import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule, type ThrottlerOptions } from '@nestjs/throttler';
import type { Env } from '../config/env.schema.js';

// Nombres de los throttlers: cada guard cuenta solo el suyo (D9 «Límite por IP»).
export const LOGIN_THROTTLER_NAME = 'login';
export const CART_ISSUE_THROTTLER_NAME = 'cart-issue';
export const WEB_ORDER_THROTTLER_NAME = 'web-order';
export const WEB_ORDER_NO_IP_THROTTLER_NAME = 'web-order-no-ip';
export const WEB_ORDER_READ_THROTTLER_NAME = 'web-order-read';
export const CUSTOMER_AUTH_THROTTLER_NAME = 'customer-auth';
export const CUSTOMER_LOGIN_THROTTLER_NAME = 'customer-login';
export const WEB_ORDER_ACCOUNT_THROTTLER_NAME = 'web-order-account';

// Redes de seguridad fijas (D7): el cupo de los pedidos web sin IP y el de lectura por IP.
export const WEB_ORDER_NO_IP_LIMIT = 200;
export const WEB_ORDER_READ_LIMIT = 120;
export const WEB_ORDER_READ_WINDOW_MS = 60_000;

// Límite de intentos de inicio de sesión: 5 por correo en 15 minutos, sea cual sea el resultado
// (incluso con la contraseña correcta). Otros correos no se ven afectados.
export const LOGIN_ATTEMPTS_LIMIT = 5;
export const LOGIN_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;

export const LOGIN_THROTTLER: ThrottlerOptions = {
  name: LOGIN_THROTTLER_NAME,
  ttl: LOGIN_ATTEMPTS_WINDOW_MS,
  limit: LOGIN_ATTEMPTS_LIMIT,
};

const named = (name: string, ttl: number, limit: number): ThrottlerOptions => ({
  name,
  ttl,
  limit,
});

// La lista de throttlers: `login` fijo y los demás con los valores de la configuración.
export function throttlerOptions(config: ConfigService<Env, true>): ThrottlerOptions[] {
  const read = (key: keyof Env): number => config.get(key, { infer: true }) as number;
  const cartWindow = read('CART_ISSUE_WINDOW_SECONDS') * 1000;
  const webWindow = read('WEB_ORDER_WINDOW_SECONDS') * 1000;
  const accountWindow = read('CUSTOMER_AUTH_WINDOW_SECONDS') * 1000;
  return [
    LOGIN_THROTTLER,
    named(CART_ISSUE_THROTTLER_NAME, cartWindow, read('CART_ISSUE_LIMIT')),
    named(WEB_ORDER_THROTTLER_NAME, webWindow, read('WEB_ORDER_LIMIT')),
    named(WEB_ORDER_NO_IP_THROTTLER_NAME, webWindow, WEB_ORDER_NO_IP_LIMIT),
    named(WEB_ORDER_READ_THROTTLER_NAME, WEB_ORDER_READ_WINDOW_MS, WEB_ORDER_READ_LIMIT),
    named(CUSTOMER_AUTH_THROTTLER_NAME, accountWindow, read('CUSTOMER_AUTH_LIMIT')),
    named(CUSTOMER_LOGIN_THROTTLER_NAME, accountWindow, read('CUSTOMER_LOGIN_LIMIT')),
    named(WEB_ORDER_ACCOUNT_THROTTLER_NAME, webWindow, read('WEB_ORDER_LIMIT')),
  ];
}

// Un solo registro de `@nestjs/throttler` con los throttlers con nombre. Es global para que los
// guards de las rutas de cualquier contexto encuentren sus opciones y su almacén en memoria.
@Global()
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: throttlerOptions,
    }),
  ],
  exports: [ThrottlerModule],
})
export class ThrottlingModule {}

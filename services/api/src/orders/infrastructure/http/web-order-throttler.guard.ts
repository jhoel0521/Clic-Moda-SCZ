import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import type { CustomerPrincipal } from '../../../shared/infrastructure/auth/customer-session.js';
import {
  WEB_ORDER_ACCOUNT_THROTTLER_NAME,
  WEB_ORDER_NO_IP_THROTTLER_NAME,
  WEB_ORDER_THROTTLER_NAME,
} from '../../../shared/infrastructure/http/throttling.module.js';

type RequestLike = {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  user?: unknown;
};

const logger = new Logger('WebOrderThrottler');
const NO_IP_WARNING = 'Pedido web sin IP de la clienta: revisa el proxy y TRUST_PROXY';

const hasForwardedFor = (request: RequestLike): boolean =>
  Boolean(request.headers?.['x-forwarded-for']);

// La clienta con sesión, si la hay: el token del personal nunca llega aquí como `request.user`.
const customerOf = (request: RequestLike): CustomerPrincipal | null => {
  const user = request.user as Partial<CustomerPrincipal> | undefined | null;
  return user?.kind === 'customer' && typeof user.id === 'string'
    ? (user as CustomerPrincipal)
    : null;
};

// El throttler que le toca a la petición: el de su cuenta con sesión; sin ella, el de su IP o el de
// «sin IP» según traiga `X-Forwarded-For`.
function throttlerOf(request: RequestLike): string {
  if (customerOf(request)) return WEB_ORDER_ACCOUNT_THROTTLER_NAME;
  return hasForwardedFor(request) ? WEB_ORDER_THROTTLER_NAME : WEB_ORDER_NO_IP_THROTTLER_NAME;
}

// Límite de pedidos web (D7, D12). Con sesión de clienta cuenta en `web-order-account` por cuenta,
// con o sin IP. Sin sesión, con `X-Forwarded-For` cuenta en `web-order` por IP de la clienta y sin
// esa cabecera en `web-order-no-ip`, todas juntas, y deja un aviso sin datos de la petición.
@Injectable()
export class WebOrderThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: Record<string, unknown>): Promise<string> {
    const { ip } = request as RequestLike;
    const customer = customerOf(request);
    if (customer) return `web-order-account:${customer.id}`;
    return hasForwardedFor(request) ? `web-order:${ip ?? 'desconocido'}` : 'web-order:sin-ip';
  }

  // Cuenta solo el throttler que le toca a la petición; los demás pasan sin contar.
  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const request = requestProps.context.switchToHttp().getRequest<RequestLike>();
    const mine = throttlerOf(request);
    if (requestProps.throttler.name !== mine) return true;
    if (mine === WEB_ORDER_NO_IP_THROTTLER_NAME) logger.warn(NO_IP_WARNING);
    return super.handleRequest(requestProps);
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import {
  WEB_ORDER_NO_IP_THROTTLER_NAME,
  WEB_ORDER_THROTTLER_NAME,
} from '../../../shared/infrastructure/http/throttling.module.js';

type RequestLike = { ip?: string; headers?: Record<string, string | string[] | undefined> };

const logger = new Logger('WebOrderThrottler');
const NO_IP_WARNING = 'Pedido web sin IP de la clienta: revisa el proxy y TRUST_PROXY';

const hasForwardedFor = (request: RequestLike): boolean =>
  Boolean(request.headers?.['x-forwarded-for']);

// Límite de pedidos web (D7). Con `X-Forwarded-For` cuenta en `web-order` por IP de la clienta; sin
// esa cabecera cuenta en `web-order-no-ip`, todas juntas, y deja un aviso sin datos de la petición.
@Injectable()
export class WebOrderThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: Record<string, unknown>): Promise<string> {
    const { ip } = request as RequestLike;
    return hasForwardedFor(request) ? `web-order:${ip ?? 'desconocido'}` : 'web-order:sin-ip';
  }

  // Cuenta solo el throttler que le toca a la petición; los demás pasan sin contar.
  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const request = requestProps.context.switchToHttp().getRequest<RequestLike>();
    const withIp = hasForwardedFor(request);
    const mine = withIp ? WEB_ORDER_THROTTLER_NAME : WEB_ORDER_NO_IP_THROTTLER_NAME;
    if (requestProps.throttler.name !== mine) return true;
    if (!withIp) logger.warn(NO_IP_WARNING);
    return super.handleRequest(requestProps);
  }
}

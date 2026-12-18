import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { WEB_ORDER_READ_THROTTLER_NAME } from '../../../shared/infrastructure/http/throttling.module.js';

type RequestLike = { ip?: string; headers?: Record<string, string | string[] | undefined> };

// Límite de lectura de un pedido por IP de la clienta (D7). Sin `X-Forwarded-For` no cuenta nada. Las
// direcciones IPv6 de una misma red /64 cuentan como una (D5), y la ruta de avisos en vivo usa este mismo
// guard con su propio contador.
@Injectable()
export class PublicOrderReadThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: Record<string, unknown>): Promise<string> {
    const tracker = await super.getTracker(request);
    return `web-order-read:${tracker ?? 'desconocido'}`;
  }

  // Cuenta solo `web-order-read` y solo si la petición trae la IP de la clienta.
  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== WEB_ORDER_READ_THROTTLER_NAME) return true;
    const request = requestProps.context.switchToHttp().getRequest<RequestLike>();
    if (!request.headers?.['x-forwarded-for']) return true;
    return super.handleRequest(requestProps);
  }
}

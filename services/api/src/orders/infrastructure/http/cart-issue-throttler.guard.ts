import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { CART_ISSUE_THROTTLER_NAME } from '../../../shared/infrastructure/http/throttling.module.js';

type RequestLike = { ip?: string };

// Límite de emisión de carritos por IP de la clienta (D9). `request.ip` ya es la de la clienta cuando
// `X-Forwarded-For` llega de un origen de confianza (`TRUST_PROXY`).
@Injectable()
export class CartIssueThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: Record<string, unknown>): Promise<string> {
    const { ip } = request as RequestLike;
    return `cart:${ip ?? 'desconocido'}`;
  }

  // Cuenta solo `cart-issue`; el de inicio de sesión no gasta este cupo ni al revés.
  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== CART_ISSUE_THROTTLER_NAME) return true;
    return super.handleRequest(requestProps);
  }
}

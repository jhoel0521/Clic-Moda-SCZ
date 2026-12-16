import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { LOGIN_THROTTLER_NAME } from '../../../shared/infrastructure/http/throttling.module.js';

type RequestLike = { body?: { email?: unknown }; ip?: string };

@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  // La clave es el correo normalizado; sin correo (petición mal formada) se usa la IP.
  protected async getTracker(request: Record<string, unknown>): Promise<string> {
    const { body, ip } = request as RequestLike;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    return `login:${email || ip || 'desconocido'}`;
  }

  // El módulo registra varios throttlers y el guard base cuenta todos: este cuenta solo `login`.
  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== LOGIN_THROTTLER_NAME) return true;
    return super.handleRequest(requestProps);
  }
}

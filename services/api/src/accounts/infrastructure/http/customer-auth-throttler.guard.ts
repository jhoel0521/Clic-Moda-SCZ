import { Injectable, type ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { CUSTOMER_AUTH_THROTTLER_NAME } from '../../../shared/infrastructure/http/throttling.module.js';
import { sharedThrottleKey } from './throttle-key.js';

// Cupo por IP de las rutas de entrada de clientas (D12): registrarse, entrar, Google al empezar y al
// volver, y usar el enlace. Todo intento cuenta, salga bien o mal, y las rutas comparten el cupo.
@Injectable()
export class CustomerAuthThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: Record<string, unknown>): Promise<string> {
    return `customer-auth:${(request as { ip?: string }).ip ?? 'desconocido'}`;
  }

  protected generateKey(_context: ExecutionContext, suffix: string, name: string): string {
    return sharedThrottleKey(name, suffix);
  }

  // El módulo registra varios throttlers y el guard base cuenta todos: este cuenta solo el suyo.
  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== CUSTOMER_AUTH_THROTTLER_NAME) return true;
    return super.handleRequest(requestProps);
  }
}

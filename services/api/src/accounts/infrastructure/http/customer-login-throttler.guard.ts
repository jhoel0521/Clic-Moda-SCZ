import { Injectable, type ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { CustomerPrincipal } from '../../../shared/infrastructure/auth/customer-session.js';
import { CUSTOMER_LOGIN_THROTTLER_NAME } from '../../../shared/infrastructure/http/throttling.module.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { sharedThrottleKey } from './throttle-key.js';

type RequestLike = { body?: { email?: unknown }; user?: unknown };

// Por cuenta al cambiar la contraseña; por correo normalizado al entrar. Un texto que no es correo
// no tiene clave: no cuenta aquí (solo en el cupo de la IP).
function keyOf(request: RequestLike): string | null {
  const user = request.user as Partial<CustomerPrincipal> | undefined | null;
  if (user?.kind === 'customer' && typeof user.id === 'string') {
    return `customer-login:account:${user.id}`;
  }
  const email = request.body?.email;
  if (typeof email !== 'string') return null;
  try {
    return `customer-login:${AccountEmail.of(email).value}`;
  } catch (error) {
    if (error instanceof FieldValidationError) return null;
    throw error;
  }
}

// Intentos de entrar con contraseña (D12): todo intento cuenta, salga bien o mal, como el del personal.
@Injectable()
export class CustomerLoginThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: Record<string, unknown>): Promise<string> {
    return keyOf(request as RequestLike) ?? 'customer-login:ninguno';
  }

  protected generateKey(_context: ExecutionContext, suffix: string, name: string): string {
    return sharedThrottleKey(name, suffix);
  }

  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== CUSTOMER_LOGIN_THROTTLER_NAME) return true;
    const request = requestProps.context.switchToHttp().getRequest<RequestLike>();
    if (keyOf(request) === null) return true;
    return super.handleRequest(requestProps);
  }
}

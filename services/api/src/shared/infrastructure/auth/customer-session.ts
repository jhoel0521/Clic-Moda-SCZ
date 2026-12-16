import { Authenticate, SessionCookieProvider } from '@nestjs/authentication';
import { applyDecorators, type ExecutionContext, Inject, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

// Quien entró con la sesión de una clienta: nunca lleva roles ni sirve en rutas del personal.
export interface CustomerPrincipal {
  readonly id: string;
  readonly kind: 'customer';
}

// Clave de metadatos que marca una ruta de clienta (D8).
export const CUSTOMER_ROUTE = 'customer-route';

// Base del proveedor de la sesión de clienta: sin la marca en el método ni en la clase no lee la
// cookie, así que el orden de los proveedores no decide qué rutas abre una sesión.
export abstract class CustomerSessionProvider extends SessionCookieProvider<CustomerPrincipal> {
  @Inject(Reflector) protected readonly reflector!: Reflector;

  override async authenticate(
    context: ExecutionContext
  ): ReturnType<SessionCookieProvider<CustomerPrincipal>['authenticate']> {
    const marked = this.reflector.getAllAndOverride<boolean | undefined>(CUSTOMER_ROUTE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (marked !== true) return null;
    return super.authenticate(context);
  }
}

// Marca una ruta (o un controlador) como de clienta. Con `optional`, sin sesión sigue sin cuenta.
export function CustomerRoute(
  options: { optional?: boolean } = {}
): ClassDecorator & MethodDecorator {
  return applyDecorators(
    SetMetadata(CUSTOMER_ROUTE, true),
    Authenticate({ providers: [CustomerSessionProvider], optional: options.optional })
  );
}

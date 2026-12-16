import { Public } from '@nestjs/authentication';
import { type INestApplication, RequestMethod } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, ModulesContainer } from '@nestjs/core';
import { ROLES_KEY } from '../../src/identity/infrastructure/http/roles.constants.js';
import { CUSTOMER_ROUTE } from '../../src/shared/infrastructure/auth/customer-session.js';

// La clasificación de D8: del personal (ni `@Public()` ni `@CustomerRoute`), de clienta o pública.
export type RouteKind = 'staff' | 'customer' | 'public';

export interface RouteInfo {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  // La ruta con cada `:param` reemplazado por un uuid válido, lista para llamarla.
  path: string;
  // La ruta como se declaró, con sus `:param`.
  template: string;
  kind: RouteKind;
  // Lleva `@Public()` y a la vez la marca de clienta (nunca debe pasar).
  publicAndCustomer: boolean;
  // De clienta con sesión opcional (`@CustomerRoute({ optional: true })`).
  optional: boolean;
  hasRoles: boolean;
}

type Meta = {
  getMetadata(key: unknown, target: object): unknown;
  getMetadataKeys(t: object): unknown[];
};
const meta = Reflect as unknown as Meta;

const METHODS = new Map<number, RouteInfo['method']>([
  [RequestMethod.GET, 'get'],
  [RequestMethod.POST, 'post'],
  [RequestMethod.PUT, 'put'],
  [RequestMethod.PATCH, 'patch'],
  [RequestMethod.DELETE, 'delete'],
]);

type Handler = (...args: never[]) => unknown;

const SAMPLE_UUID = '3f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f607';

// La clave de metadatos de `@Public()`: el paquete no la exporta, así que se descubre aplicando el
// decorador a una función de prueba y mirando cuál de sus claves vale `true`.
function publicKey(): unknown {
  const probe = function probe(): void {};
  (Public() as MethodDecorator)({}, 'probe', { value: probe });
  return meta.getMetadataKeys(probe).find((key) => meta.getMetadata(key, probe) === true);
}

const first = (value: unknown): string => String(Array.isArray(value) ? value[0] : (value ?? ''));

function joinPath(prefix: unknown, path: unknown): string {
  const parts = [first(prefix), first(path)].map((part) => part.replace(/^\/+|\/+$/g, ''));
  return `/${parts.filter(Boolean).join('/')}`;
}

// El valor de un metadato en el método y, si no está ahí, en el controlador.
const overridden = (key: unknown, handler: object, controller: object): unknown =>
  meta.getMetadata(key, handler) ?? meta.getMetadata(key, controller);

// `optional: true` en cualquier metadato del método (lo deja `@CustomerRoute({ optional: true })`).
function isOptional(handler: object): boolean {
  return meta
    .getMetadataKeys(handler)
    .some(
      (key) =>
        (meta.getMetadata(key, handler) as { optional?: boolean } | undefined)?.optional === true
    );
}

function describeRoute(controller: object, handler: Handler, key: unknown): RouteInfo | null {
  const method = METHODS.get(meta.getMetadata('method', handler) as number);
  if (!method) return null;
  const template = joinPath(
    meta.getMetadata('path', controller),
    meta.getMetadata('path', handler)
  );
  const isPublic = overridden(key, handler, controller) === true;
  const customer = overridden(CUSTOMER_ROUTE, handler, controller) === true;
  const kind: RouteKind = isPublic ? 'public' : customer ? 'customer' : 'staff';
  return {
    ...{ method, template, kind, publicAndCustomer: isPublic && customer },
    ...{ path: template.replace(/:\w+/g, SAMPLE_UUID), optional: isOptional(handler) },
    hasRoles: overridden(ROLES_KEY, handler, controller) !== undefined,
  };
}

// Todas las rutas de la app, sacadas de los metadatos de Nest (`DiscoveryService`), clasificadas.
export function listRoutes(app: INestApplication): RouteInfo[] {
  const discovery = new DiscoveryService(app.get(ModulesContainer));
  const scanner = new MetadataScanner();
  const key = publicKey();
  const routes: RouteInfo[] = [];
  for (const { instance, metatype } of discovery.getControllers()) {
    if (!instance || !metatype) continue;
    for (const name of scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
      const handler = (instance as Record<string, Handler>)[name] as Handler;
      const route = describeRoute(metatype, handler, key);
      if (route) routes.push(route);
    }
  }
  return routes;
}

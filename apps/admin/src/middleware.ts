import type { APIContext, MiddlewareNext } from 'astro';
import { defineMiddleware } from 'astro:middleware';
import { currentSession } from './lib/current-session';
import { withNoStore } from './lib/no-store';
import { noindexEnabled, withNoindex } from './lib/noindex';
import { clearSession, readSession, saveSession, SESSION_COOKIE } from './lib/session';

// Archivos estáticos: pasan tal cual, sin comprobar la sesión ni cambiar sus cabeceras.
const STATIC_PATHS = ['/favicon.svg', '/favicon.ico', '/apple-touch-icon.png'];
const isStatic = (path: string): boolean => STATIC_PATHS.includes(path) || path.startsWith('/_');
// Rutas que responden sin sesión.
const PUBLIC_ROUTES = ['/login', '/api/login', '/api/logout'];
const toLogin = (context: APIContext): Response =>
  context.redirect(`/login?next=${encodeURIComponent(context.url.pathname + context.url.search)}`);

// /api/*: no renueva ni borra la cookie (una respuesta atrasada podría pisar una entrada o una salida de otra pestaña).
// Sin cookie, 401; con cookie, decide la API.
async function guardApi(context: APIContext, next: MiddlewareNext): Promise<Response> {
  const session = readSession(context.cookies.get(SESSION_COOKIE)?.value);
  context.locals.session = session;
  if (session || PUBLIC_ROUTES.includes(context.url.pathname)) return next();
  return Response.json({ message: 'Se requiere iniciar sesión' }, { status: 401 });
}

// Pantallas (también /login): la API confirma la sesión en cada una. Si dice 401, borra la cookie y lleva a entrar;
// si no responde, usa la copia de la cookie.
async function guardScreen(context: APIContext, next: MiddlewareNext): Promise<Response> {
  const raw = context.cookies.get(SESSION_COOKIE)?.value;
  const current = await currentSession(raw);
  if (current.state === 'cerrada') {
    if (raw) clearSession(context.cookies);
    context.locals.session = null;
    return context.url.pathname === '/login' ? next() : toLogin(context);
  }
  context.locals.session = current.session;
  if (current.state === 'activa' && current.rewrite) saveSession(context.cookies, current.session);
  return next();
}

function guard(context: APIContext, next: MiddlewareNext): Promise<Response> {
  return context.url.pathname.startsWith('/api/') ? guardApi(context, next) : guardScreen(context, next);
}

// Demo pública: que los buscadores no la muestren (SITE_NOINDEX=1), también en la pantalla de acceso.
export const onRequest = defineMiddleware(async (context, next) => {
  const response = isStatic(context.url.pathname) ? await next() : withNoStore(await guard(context, next));
  return noindexEnabled() ? withNoindex(response) : response;
});

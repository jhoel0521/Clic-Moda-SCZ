import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { FALLBACK_SETTINGS } from '../lib/settings';
import { RULES } from './cart-harness';
import { stubApi, type ApiWorld, type RecordedRequest } from './api-stub';
import { cookieHeader, cookieNamed, setCookies, type SetCookie } from './cookies';
import { testLocals, type TestLocals } from './locals';

// Piezas comunes de las pruebas de páginas de cuenta: pide una página y lee lo que respondió.
export const ORIGIN = 'https://tienda.test';

export interface Visit {
  /** `GET` por defecto. */
  method?: 'GET' | 'POST';
  /** Campos del formulario de un `POST`. */
  form?: Record<string, string>;
  /** Cookies del navegador. */
  cookies?: Record<string, string>;
  world?: ApiWorld;
  locals?: Partial<TestLocals>;
  headers?: Record<string, string>;
}

export interface Visited {
  response: Response;
  cookies: string[];
  api: RecordedRequest[];
  /** Dónde redirige, o null. */
  location: string | null;
  text(): Promise<string>;
  cookie(name: string): SetCookie | undefined;
}

type Page = Parameters<AstroContainer['renderToResponse']>[0];

function requestFor(path: string, visit: Visit): Request {
  const headers: Record<string, string> = { ...visit.headers };
  if (visit.cookies) headers['cookie'] = cookieHeader(visit.cookies);
  const init: RequestInit = { method: visit.method ?? 'GET', headers };
  if (visit.form) init.body = new URLSearchParams(visit.form);
  return new Request(`${ORIGIN}${path}`, init);
}

export async function visit(page: Page, path: string, options: Visit = {}): Promise<Visited> {
  const world = { settings: FALLBACK_SETTINGS, rules: RULES, ...options.world };
  const api = stubApi(world);
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(page, {
    request: requestFor(path, options),
    locals: testLocals(options.locals),
  });
  const cookies = setCookies(response);
  return {
    response,
    cookies,
    api,
    location: response.headers.get('location'),
    text: () => response.text(),
    cookie: (name) => cookieNamed(cookies, name),
  };
}

// Las llamadas de la API a una ruta, por método y ruta.
export const callsTo = (api: RecordedRequest[], method: string, pathname: string) =>
  api.filter((request) => request.method === method && request.pathname === pathname);

// El texto visible de un HTML: sin etiquetas y con los espacios juntos.
export const visibleText = (html: string): string =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

// Las etiquetas `<button …>` de un HTML.
export const buttons = (html: string): string[] => html.match(/<button[^>]*>/g) ?? [];

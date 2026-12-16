import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { readCart, writeCart, type CartLine } from '../lib/cart';
import type { Product } from '../lib/catalog';
import type { CheckoutRules } from '../lib/checkout-rules';
import { FALLBACK_SETTINGS } from '../lib/settings';
import Carrito from '../pages/carrito.astro';
import { detail, stubApi, type ApiWorld, type RecordedRequest } from './api-stub';
import { cookieHeader, cookieNamed, setCookies } from './cookies';
import { testLocals, type TestLocals } from './locals';

// Piezas comunes de las pruebas de /carrito: la API simulada, la petición y la lectura de las cookies.
export const RULES: CheckoutRules = { maxPairs: 2, maxLines: 5, holdSeconds: 1800 };

export const variant = (
  sku: string,
  size: string,
  availability: 'in_stock' | 'out',
  price = '280.00'
) => ({ size, color: 'Beige', sku, price, availability });

export const SANDALIA: Product = detail({
  slug: 'sandalia-mia',
  name: 'Sandalia Mia',
  variants: [variant('MIA-37-BEI', '37', 'in_stock'), variant('MIA-38-BEI', '38', 'out')],
});

export const line = (sku = 'MIA-37-BEI', units = 1): CartLine => ({
  slug: 'sandalia-mia',
  sku,
  units,
});

export interface Sent {
  response: Response;
  cookies: string[];
  api: RecordedRequest[];
}

export async function send(
  request: Request,
  world: ApiWorld,
  locals: Partial<TestLocals> = {}
): Promise<Sent> {
  const api = stubApi({ settings: FALLBACK_SETTINGS, product: SANDALIA, rules: RULES, ...world });
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(Carrito, {
    request,
    locals: testLocals(locals),
  });
  return { response, cookies: setCookies(response), api };
}

export const headers = (lines: CartLine[], extra: Record<string, string> = {}) => ({
  cookie: cookieHeader({ ...(lines.length ? { carrito: writeCart(lines) } : {}), ...extra }),
});

export const post = (
  fields: Record<string, string>,
  lines: CartLine[] = [],
  world: ApiWorld = {},
  locals: Partial<TestLocals> = {},
  extra: Record<string, string> = {}
) =>
  send(
    new Request('https://tienda.test/carrito', {
      method: 'POST',
      headers: headers(lines, extra),
      body: new URLSearchParams(fields),
    }),
    world,
    locals
  );

export const get = (
  lines: CartLine[] = [],
  world: ApiWorld = {},
  extra: Record<string, string> = {}
) => send(new Request('https://tienda.test/carrito', { headers: headers(lines, extra) }), world);

export const cartAfter = ({ cookies }: Sent): CartLine[] =>
  readCart(cookieNamed(cookies, 'carrito')?.value);

export const noticeAfter = ({ cookies }: Sent): string =>
  cookieNamed(cookies, 'carrito_aviso')?.value ?? '';

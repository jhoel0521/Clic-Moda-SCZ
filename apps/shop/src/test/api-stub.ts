import { vi } from 'vitest';
import {
  catalog,
  type CardProduct,
  type Photo,
  type CatalogPage,
  type Filters,
  type Product,
} from '../lib/catalog';
import { FALLBACK_SETTINGS, settingsStore, type StoreSettings } from '../lib/settings';
import { forgetMaps } from '../lib/maps';
import { rulesStore, type CheckoutRules } from '../lib/checkout-rules';
import type { PublicOrder, PublicRefund } from '../lib/orders';
import type { PrivacyTerms } from '../lib/privacy-terms';
import { optionsStore, type Account } from '../lib/account-api';
import type { CartLine } from '../lib/cart';

// Respuestas simuladas de la API por ruta. `null` en una ruta = 404; un Error = la API no responde.
export interface ApiWorld {
  settings?: StoreSettings;
  list?: CatalogPage | Error;
  filters?: Filters;
  product?: Product | null | Error;
  slugs?: { slug: string; updatedAt: string }[];
  rules?: CheckoutRules | Error;
  /** Plazos de GET /public/privacy-terms; `null` responde 503 y ausente 404. */
  privacyTerms?: PrivacyTerms | null;
  /** Pedidos públicos por id; un id ausente (o null) responde 404. */
  orders?: Record<string, PublicOrder | null | Error>;
  /** Respuesta de POST /public/orders: un estado con su cuerpo, o un Error si la API no responde. */
  placeOrder?: { status: number; body: unknown } | Error;
  /** La cuenta con sesión; `null` (o ausente) = sin sesión: las rutas que la exigen dan 401. */
  account?: Account | null;
  /** Respuesta de GET /public/account-options. Ausente = Google apagado. */
  accountOptions?: { google: boolean };
  /** Carrito guardado en la cuenta. */
  savedCart?: CartLine[];
  /** Lista de deseos: los slugs guardados y las tarjetas que la API sabe pintar. */
  wishlist?: { slugs: string[]; cards: CardProduct[] };
  /** Pedidos de la cuenta, del más nuevo al más viejo; la API los pagina de a 20. */
  accountOrders?: PublicOrder[];
  /** Qué dice GET /customer/orders/:id/account-link de cada pedido, por id; los ausentes dan `NONE`. */
  orderLinks?: Record<string, 'MINE' | 'AVAILABLE' | 'NONE'>;
  /** `"<MÉTODO> <ruta>"` → respuesta forzada, que gana sobre lo anterior. `status: 0` = la API no responde. */
  accountReplies?: Record<string, AccountOverride>;
}

export interface AccountOverride {
  status: number;
  body?: unknown;
  setCookie?: string | string[];
}

// Lo que la API simulada recibió.
export interface RecordedRequest {
  method: string;
  pathname: string;
  /** La consulta con su `?`, o vacía. */
  search: string;
  headers: Record<string, string>;
  body: unknown;
}

export const EMPTY_FILTERS: Filters = {
  total: 0,
  categories: [],
  sizes: [],
  colors: [],
  prices: [],
  availableCount: 0,
};

export function stubApi(world: ApiWorld): RecordedRequest[] {
  settingsStore.reset();
  rulesStore.reset();
  catalog.reset();
  forgetMaps();
  optionsStore.reset();
  const state = startState(world);
  const received: RecordedRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL, init?: RequestInit) => {
      const request = record(input, init);
      received.push(request);
      return Promise.resolve(answer(request, world, state));
    })
  );
  return received;
}

function record(input: string | URL, init?: RequestInit): RecordedRequest {
  const headers = Object.fromEntries(
    [...new Headers(init?.headers).entries()].map(([name, value]) => [name.toLowerCase(), value])
  );
  const raw = typeof init?.body === 'string' ? init.body : null;
  return {
    method: init?.method ?? 'GET',
    pathname: new URL(String(input)).pathname,
    search: new URL(String(input)).search,
    headers,
    body: raw === null ? null : (JSON.parse(raw) as unknown),
  };
}

function answer(request: RecordedRequest, world: ApiWorld, state: AccountState): Response {
  const { pathname, method } = request;
  const account = answerAccount(request, world, state);
  if (account) return account;
  if (pathname === '/store-settings') return Response.json(world.settings ?? FALLBACK_SETTINGS);
  if (pathname === '/public/catalog') return reply(world.list);
  if (pathname === '/public/catalog/filters') return reply(world.filters ?? EMPTY_FILTERS);
  if (pathname === '/public/catalog/slugs') return reply(world.slugs ?? []);
  if (pathname.startsWith('/public/catalog/products/')) return reply(world.product);
  if (pathname === '/public/checkout-rules') return reply(world.rules);
  if (pathname === '/public/privacy-terms') return terms(world.privacyTerms);
  if (pathname.startsWith('/public/orders/')) return reply(world.orders?.[pathname.split('/')[3]!]);
  if (pathname === '/public/orders' && method === 'POST') return placed(world.placeOrder);
  return new Response(null, { status: 404 });
}

function terms(value: ApiWorld['privacyTerms']): Response {
  if (value === null) return new Response(null, { status: 503 });
  return reply(value);
}

function placed(value: ApiWorld['placeOrder']): Response {
  if (value instanceof Error) throw value;
  if (!value) return new Response(null, { status: 404 });
  return Response.json(value.body, { status: value.status });
}

function reply(value: unknown): Response {
  if (value instanceof Error) throw value;
  if (value === null || value === undefined) return new Response(null, { status: 404 });
  return Response.json(value);
}

// Una devolución como la sirve la API en la vista pública (`refunds` de un pedido). Sin argumentos, una por
// devolver; con monto y día, una devuelta. El sembrado la pone en `orders[id].refunds` y el resto lo sirve tal cual.
export const refundOf = (cents: number | null = null, at: string | null = null): PublicRefund => ({
  status: cents === null ? 'DUE' : 'DONE',
  cents,
  at,
});

export const card = (over: Partial<CardProduct> = {}): CardProduct => ({
  slug: 'bota-andes',
  name: 'Bota Andes',
  category: { name: 'Botas', slug: 'botas' },
  price: '349.90',
  priceVaries: false,
  availability: 'in_stock',
  variants: [
    { size: '38', color: 'Negro', sku: 'BOT-38-NEG', price: '349.90', availability: 'in_stock' },
    { size: '39', color: 'Negro', sku: 'BOT-39-NEG', price: '349.90', availability: 'low' },
    { size: '40', color: 'Negro', sku: 'BOT-40-NEG', price: '349.90', availability: 'out' },
  ],
  photo: {
    alt: 'Frente',
    card: '/m/a/card-1.webp',
    thumb: '/m/a/thumb-1.webp',
    link: '/m/a/link-1.jpg',
    color: 'Negro',
  },
  updatedAt: '2026-11-02T00:00:00.000Z',
  ...over,
});

const DETAIL_PHOTOS: Photo[] = [
  {
    alt: 'Frente',
    card: '/m/a/card-1.webp',
    thumb: '/m/a/thumb-1.webp',
    link: '/m/a/link-1.jpg',
    color: 'Negro',
  },
  {
    alt: 'Lado',
    card: '/m/b/card-1.webp',
    thumb: '/m/b/thumb-1.webp',
    link: '/m/b/link-1.jpg',
    color: null,
  },
];

export const detail = (over: Partial<Product> = {}): Product => ({
  slug: 'bota-andes',
  name: 'Bota Andes',
  category: { name: 'Botas', slug: 'botas' },
  price: '349.90',
  priceVaries: false,
  availability: 'in_stock',
  updatedAt: '2026-11-02T00:00:00.000Z',
  description: 'Cuero genuino, suela de goma.',
  photos: DETAIL_PHOTOS,
  variants: [
    { size: '38', color: 'Negro', sku: 'BOT-38-NEG', price: '349.90', availability: 'in_stock' },
    { size: '39', color: 'Negro', sku: 'BOT-39-NEG', price: '349.90', availability: 'low' },
    { size: '40', color: 'Negro', sku: 'BOT-40-NEG', price: '349.90', availability: 'out' },
  ],
  ...over,
});

export const page = (items: CardProduct[], over: Partial<CatalogPage> = {}): CatalogPage => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 12,
  ...over,
});

export const withWhatsapp = (number = '59171234567'): StoreSettings => ({
  ...FALLBACK_SETTINGS,
  contact: { ...FALLBACK_SETTINGS.contact, whatsapp: number },
});

// ---- Rutas de cuenta ----

export const SESSION_COOKIE =
  'clic_customer_sid=abc; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax';
export const SESSION_CLEARED = 'clic_customer_sid=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax';
const GOOGLE_COOKIE = 'oidc_tx=tx1; Max-Age=600; Path=/; HttpOnly; SameSite=Lax';
const GOOGLE_CLEARED = 'oidc_tx=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax';
const ORDERS_PAGE_SIZE = 20;

export const account = (over: Partial<Account> = {}): Account => ({
  id: '0a1b2c3d-0000-4000-8000-0000000000a1',
  email: 'ana@example.com',
  name: 'Ana',
  phone: '+59171234567',
  phoneValidated: false,
  hasPassword: true,
  hasGoogle: false,
  profileComplete: true,
  ...over,
});

interface AccountState {
  account: Account | null;
  cart: CartLine[];
  slugs: string[];
  /** Estado de cada pedido frente a la cuenta; reclamar uno `AVAILABLE` lo deja `MINE`. */
  links: Record<string, 'MINE' | 'AVAILABLE' | 'NONE'>;
}

const startState = (world: ApiWorld): AccountState => ({
  account: world.account ?? null,
  cart: [...(world.savedCart ?? [])],
  slugs: [...(world.wishlist?.slugs ?? [])],
  links: { ...world.orderLinks },
});

function accountResponse(status: number, body?: unknown, cookies: string[] = []): Response {
  const headers = new Headers();
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  if (body === undefined) return new Response(null, { status, headers });
  return Response.json(body, { status, headers });
}

const failure = (status: number, error: string, message: string): Response =>
  accountResponse(status, { statusCode: status, error, message });

interface Call {
  request: RecordedRequest;
  world: ApiWorld;
  state: AccountState;
  slug: string;
}

type Handler = (call: Call) => Response;

const bodyOf = (call: Call): Record<string, unknown> =>
  (call.request.body ?? {}) as Record<string, unknown>;

function signUp(call: Call): Response {
  const email = String(bodyOf(call)['email'] ?? '');
  const base =
    call.world.account ?? account({ email, name: null, phone: null, profileComplete: false });
  call.state.account = base;
  return accountResponse(201, base, [SESSION_COOKIE]);
}

function signIn(call: Call): Response {
  if (!call.state.account) {
    return failure(401, 'INVALID_CREDENTIALS', 'El correo o la contraseña no coinciden');
  }
  return accountResponse(200, call.state.account, [SESSION_COOKIE]);
}

function googleFinish(call: Call): Response {
  if (!call.state.account) return failure(400, 'OIDC_FAILED', 'No se pudo entrar con Google');
  return accountResponse(200, { account: call.state.account }, [SESSION_COOKIE, GOOGLE_CLEARED]);
}

function patchMe(call: Call): Response {
  const current = call.state.account!;
  const { name, phone } = bodyOf(call) as { name?: string; phone?: string };
  const next = { ...current, name: name ?? current.name, phone: phone ?? current.phone };
  if (phone !== undefined && phone !== current.phone) next.phoneValidated = false;
  call.state.account = { ...next, profileComplete: !!next.name && !!next.phone };
  return accountResponse(200, call.state.account);
}

function putCart(call: Call): Response {
  call.state.cart = ((bodyOf(call)['lines'] ?? []) as CartLine[]).map((line) => ({ ...line }));
  return accountResponse(200, { lines: call.state.cart });
}

function listWishlist({ world, state }: Call): Response {
  const cards = (world.wishlist?.cards ?? []).filter((card) => state.slugs.includes(card.slug));
  return accountResponse(200, { items: cards });
}

function saveSlug({ state, slug }: Call): Response {
  if (!state.slugs.includes(slug)) state.slugs.unshift(slug);
  return accountResponse(200, { saved: true });
}

function removeSlug({ state, slug }: Call): Response {
  state.slugs = state.slugs.filter((saved) => saved !== slug);
  return accountResponse(204);
}

function listOrders({ world, request }: Call): Response {
  const page = Number(new URLSearchParams(request.search).get('page') ?? '1') || 1;
  const all = world.accountOrders ?? [];
  const from = (page - 1) * ORDERS_PAGE_SIZE;
  return accountResponse(200, {
    items: all.slice(from, from + ORDERS_PAGE_SIZE),
    total: all.length,
    page,
  });
}

function claimOrder(call: Call): Response {
  const orderId = String(bodyOf(call)['orderId']);
  if (call.state.links[orderId] === 'AVAILABLE') call.state.links[orderId] = 'MINE';
  return accountResponse(200, { orderId });
}

const ROUTES: Record<string, Handler> = {
  'POST /customer/auth/signup': signUp,
  'POST /customer/auth/login': signIn,
  'POST /customer/auth/logout': () => accountResponse(204, undefined, [SESSION_CLEARED]),
  'POST /customer/auth/logout/all': () => accountResponse(204, undefined, [SESSION_CLEARED]),
  'GET /customer/auth/google/login': () =>
    accountResponse(200, { url: 'https://accounts.google.test/auth?state=s1' }, [GOOGLE_COOKIE]),
  'GET /customer/auth/google/callback': googleFinish,
  'POST /customer/auth/reset': () => accountResponse(204),
  'GET /customer/me': ({ state }) => accountResponse(200, state.account),
  'PATCH /customer/me': patchMe,
  'PUT /customer/me/password': ({ state }) =>
    accountResponse(200, state.account, [SESSION_COOKIE.replace('=abc', '=nueva')]),
  'GET /customer/cart': ({ state }) => accountResponse(200, { lines: state.cart }),
  'PUT /customer/cart': putCart,
  'GET /customer/wishlist': listWishlist,
  'GET /customer/wishlist/:slug': ({ state, slug }) =>
    accountResponse(200, { saved: state.slugs.includes(slug) }),
  'PUT /customer/wishlist/:slug': saveSlug,
  'DELETE /customer/wishlist/:slug': removeSlug,
  'GET /customer/orders': listOrders,
  'POST /customer/orders/claim': claimOrder,
  'GET /customer/orders/:id/account-link': ({ state, slug }) =>
    accountResponse(200, { link: state.links[slug] ?? 'NONE' }),
};

const OPEN = /^(GET|POST) \/customer\/auth\//;

function forced({ method, pathname }: RecordedRequest, world: ApiWorld): Response | null {
  const hit = world.accountReplies?.[`${method} ${pathname}`];
  if (!hit) return null;
  if (hit.status === 0) throw new Error('API caída');
  const cookies = [hit.setCookie ?? []].flat();
  return accountResponse(hit.status, hit.body, cookies);
}

// Las rutas con un parámetro en la ruta: la lista de deseos (`:slug`) y el enlace del pedido (`:id`).
function routeOf(pathname: string): { slug: string; route: string } {
  if (pathname.startsWith('/customer/wishlist/')) {
    return { slug: pathname.split('/')[3]!, route: '/customer/wishlist/:slug' };
  }
  const link = /^\/customer\/orders\/([^/]+)\/account-link$/.exec(pathname);
  if (link) return { slug: link[1]!, route: '/customer/orders/:id/account-link' };
  return { slug: '', route: pathname };
}

function answerAccount(
  request: RecordedRequest,
  world: ApiWorld,
  state: AccountState
): Response | null {
  const { method, pathname } = request;
  if (pathname !== '/public/account-options' && !pathname.startsWith('/customer/')) return null;
  const override = forced(request, world);
  if (override) return override;
  if (pathname === '/public/account-options') {
    return accountResponse(200, { google: world.accountOptions?.google ?? false });
  }
  const { slug, route } = routeOf(pathname);
  const key = `${method} ${route}`;
  const handler = ROUTES[key];
  if (!handler) return new Response(null, { status: 404 });
  if (!state.account && !OPEN.test(key)) return failure(401, 'UNAUTHENTICATED', 'Sin sesión');
  return handler({ request, world, state, slug: decodeURIComponent(slug) });
}

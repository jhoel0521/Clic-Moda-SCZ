import { vi } from 'vitest';
import {
  catalog,
  type CardProduct,
  type CatalogPage,
  type Filters,
  type Product,
} from '../lib/catalog';
import { FALLBACK_SETTINGS, settingsStore, type StoreSettings } from '../lib/settings';
import { forgetMaps } from '../lib/maps';
import { rulesStore, type CheckoutRules } from '../lib/checkout-rules';
import type { PublicOrder } from '../lib/orders';

// Respuestas simuladas de la API por ruta. `null` en una ruta = 404; un Error = la API no responde.
export interface ApiWorld {
  settings?: StoreSettings;
  list?: CatalogPage | Error;
  filters?: Filters;
  product?: Product | null | Error;
  slugs?: { slug: string; updatedAt: string }[];
  rules?: CheckoutRules | Error;
  /** Pedidos públicos por id; un id ausente (o null) responde 404. */
  orders?: Record<string, PublicOrder | null | Error>;
  /** Respuesta de POST /public/orders: un estado con su cuerpo, o un Error si la API no responde. */
  placeOrder?: { status: number; body: unknown } | Error;
}

// Lo que la API simulada recibió.
export interface RecordedRequest {
  method: string;
  pathname: string;
  headers: Record<string, string>;
  body: unknown;
}

export const EMPTY_FILTERS: Filters = { categories: [], sizes: [] };

export function stubApi(world: ApiWorld): RecordedRequest[] {
  settingsStore.reset();
  rulesStore.reset();
  catalog.reset();
  forgetMaps();
  const received: RecordedRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL, init?: RequestInit) => {
      const request = record(input, init);
      received.push(request);
      return Promise.resolve(answer(request, world));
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
    headers,
    body: raw === null ? null : (JSON.parse(raw) as unknown),
  };
}

function answer({ pathname, method }: RecordedRequest, world: ApiWorld): Response {
  if (pathname === '/store-settings') return Response.json(world.settings ?? FALLBACK_SETTINGS);
  if (pathname === '/public/catalog') return reply(world.list);
  if (pathname === '/public/catalog/filters') return reply(world.filters ?? EMPTY_FILTERS);
  if (pathname === '/public/catalog/slugs') return reply(world.slugs ?? []);
  if (pathname.startsWith('/public/catalog/products/')) return reply(world.product);
  if (pathname === '/public/checkout-rules') return reply(world.rules);
  if (pathname.startsWith('/public/orders/')) return reply(world.orders?.[pathname.split('/')[3]!]);
  if (pathname === '/public/orders' && method === 'POST') return placed(world.placeOrder);
  return new Response(null, { status: 404 });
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
  },
  updatedAt: '2026-11-02T00:00:00.000Z',
  ...over,
});

export const detail = (over: Partial<Product> = {}): Product => ({
  slug: 'bota-andes',
  name: 'Bota Andes',
  category: { name: 'Botas', slug: 'botas' },
  price: '349.90',
  priceVaries: false,
  availability: 'in_stock',
  updatedAt: '2026-11-02T00:00:00.000Z',
  description: 'Cuero genuino, suela de goma.',
  photos: [
    {
      alt: 'Frente',
      card: '/m/a/card-1.webp',
      thumb: '/m/a/thumb-1.webp',
      link: '/m/a/link-1.jpg',
    },
    { alt: 'Lado', card: '/m/b/card-1.webp', thumb: '/m/b/thumb-1.webp', link: '/m/b/link-1.jpg' },
  ],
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

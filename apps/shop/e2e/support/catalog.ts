import { randomUUID } from 'node:crypto';
import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test';
import { solidPng } from './png';

export const API = 'http://localhost:10016';
const MANAGER = { email: 'gerente@shop-e2e.local', password: 'ShopE2ePassword1' };

export interface SeededCategory {
  id: string;
  name: string;
  slug: string;
  /** Nombres de sus modelos, del más nuevo al más viejo (el orden de «Novedades»). */
  products: string[];
}

export interface SeededCatalog {
  categories: SeededCategory[];
  /** Todos los nombres, del más nuevo al más viejo. */
  names: string[];
  /** Quita los modelos de la tienda (la API no borra productos: los desactiva). */
  cleanup: () => Promise<void>;
}

interface Session {
  api: APIRequestContext;
  mediaId: string;
}

// Un solo inicio de sesión y una sola foto por proceso (la API limita los intentos de ingreso por correo).
let session: Promise<Session> | null = null;

async function openSession(): Promise<Session> {
  const anonymous = await playwrightRequest.newContext({ baseURL: API });
  const login = await anonymous.post('/auth/login', { data: MANAGER });
  const { accessToken } = (await login.json()) as { accessToken: string };
  const api = await playwrightRequest.newContext({
    baseURL: API,
    extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` },
  });
  const file = {
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: solidPng(1000, 1250, [199, 48, 90]),
  };
  const upload = await api.post('/media', { multipart: { file, alt: 'Foto de prueba' } });
  const media = (await upload.json()) as { id: string };
  return { api, mediaId: media.id };
}

const getSession = (): Promise<Session> => (session ??= openSession());

// La API con la sesión del gerente de la prueba, para llevar un pedido de un estado a otro.
export const managerApi = async (): Promise<APIRequestContext> => (await getSession()).api;

// Precio creciente con el orden de alta: el modelo n cuesta 100 + 5 n Bs.
const priceOf = (n: number): string => (100 + 5 * n).toFixed(2);

// Ingresa stock por la cola real del inventario y espera a que el comando se aplique.
async function receiveStock(
  api: APIRequestContext,
  variantId: string,
  units: number
): Promise<void> {
  const headers = { 'Idempotency-Key': randomUUID() };
  const data = { variantId, type: 'RECEIVE', units, reason: 'Ingreso de prueba' };
  const { id } = (await (await api.post('/inventory/commands', { data, headers })).json()) as {
    id: string;
  };
  await expect
    .poll(
      async () =>
        ((await (await api.get(`/inventory/commands/${id}`)).json()) as { status: string }).status,
      { timeout: 15_000 }
    )
    .not.toBe('PENDING');
}

async function createProduct(
  { api, mediaId }: Session,
  categoryId: string,
  name: string,
  n: number,
  stock: number
): Promise<string> {
  const variants = [{ sku: `E2E-${tagOf(name)}`, size: '38', color: 'Negro', price: priceOf(n) }];
  const response = await api.post('/catalog/products', { data: { categoryId, name, variants } });
  if (!response.ok())
    throw new Error(`POST /catalog/products: ${response.status()} ${await response.text()}`);
  const { id, variants: made } = (await response.json()) as {
    id: string;
    variants: { id: string }[];
  };
  if (stock > 0 && made[0]) await receiveStock(api, made[0].id, stock);
  await api.put(`/catalog/products/${id}/photos`, { data: { mediaIds: [mediaId] } });
  return id;
}

// «Modelo abc 007» → «ABC-007»: el SKU solo admite A-Z, 0-9, punto y guion.
const tagOf = (name: string): string => name.split(' ').slice(1, 3).join('-').toUpperCase();

export interface SeedOptions {
  /** Cuántos modelos publicar. */
  count: number;
  /** Cuántas categorías nuevas; los modelos se reparten en rueda. Por omisión 1. */
  categories?: number;
  /** Pares que se ingresan de cada modelo; por omisión 0 (agotado, sin botón de compra). */
  stock?: number;
  /** Texto que se agrega al nombre de cada modelo (para probar nombres largos). */
  longName?: string;
}

const unique = (): string => Math.random().toString(36).slice(2, 6);

async function createCategories(s: Session, tag: string, total: number): Promise<SeededCategory[]> {
  const made: SeededCategory[] = [];
  for (let i = 0; i < total; i++) {
    const name = `Cat ${tag} ${i + 1}`;
    const response = await s.api.post('/catalog/categories', { data: { name } });
    const { id, slug } = (await response.json()) as { id: string; slug: string };
    made.push({ id, name, slug, products: [] });
  }
  return made;
}

// Crea modelos publicados con foto en categorías propias de este caso (cada caso filtra por la suya, así sus
// conteos valen aunque queden modelos de otros casos). El más nuevo es el último que se crea.
export async function seedCatalog({
  count,
  categories = 1,
  stock = 0,
  longName = '',
}: SeedOptions): Promise<SeededCatalog> {
  const s = await getSession();
  const tag = unique();
  const cats = await createCategories(s, tag, categories);
  const ids: string[] = [];
  for (let n = 0; n < count; n++) {
    const cat = cats[n % cats.length] as SeededCategory;
    const name = `Modelo ${tag} ${String(n).padStart(3, '0')}${longName ? ` ${longName}` : ''}`;
    ids.push(await createProduct(s, cat.id, name, n, stock));
    cat.products.unshift(name);
  }
  const names = cats
    .flatMap((cat) => cat.products)
    .sort()
    .reverse();
  return { categories: cats, names, cleanup: () => deactivate(s, ids) };
}

async function deactivate({ api }: Session, ids: string[]): Promise<void> {
  for (const id of ids)
    await api.patch(`/catalog/products/${id}/active`, { data: { active: false } });
}

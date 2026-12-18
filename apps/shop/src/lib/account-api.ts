import { apiBase } from './api-server';
import { apiCookieHeader } from './account-cookies';
import type { CartLine } from './cart';
import type { CardProduct } from './catalog';
import type { PublicOrder } from './orders';

// Cliente de servidor de la API de cuentas (D18). El navegador nunca habla con la API.
export interface AccountCallContext {
  /** Valor de la cookie `cuenta`. */
  session: string | null;
  /** Valor de la cookie `cuenta_google`. */
  oidc: string | null;
  clientIp: string | null;
}

export interface AccountReply<T> {
  status: number;
  /** El cuerpo en un 2xx; en un error, el cuerpo de error (ver `ApiErrorBody`). Nulo si no vino JSON. */
  body: T | null;
  /** Los `Set-Cookie` de la respuesta, sin tocar. */
  cookies: string[];
}

export interface Account {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  phoneValidated: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
  profileComplete: boolean;
}

export interface ApiErrorBody {
  statusCode?: number;
  error?: string;
  message?: string;
  issues?: { field?: string; message?: string }[];
}

export interface OrdersPage {
  items: PublicOrder[];
  total: number;
  page: number;
}

export const ACCOUNT_TIMEOUT_MS = 8_000;
export const OPTIONS_TTL_MS = 15_000;
// Si la API falla se vuelve a intentar a los 5 s, no en cada petición.
export const OPTIONS_RETRY_AFTER_MS = 5_000;

export class AccountUnavailableError extends Error {
  constructor() {
    super('La API de cuentas no responde');
    this.name = 'AccountUnavailableError';
  }
}

interface Call {
  method: string;
  path: string;
  body?: unknown;
}

function headersOf(ctx: AccountCallContext, hasBody: boolean): Record<string, string> {
  const cookie = apiCookieHeader({ session: ctx.session, oidc: ctx.oidc });
  return {
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(cookie ? { cookie } : {}),
    ...(ctx.clientIp ? { 'X-Forwarded-For': ctx.clientIp } : {}),
  };
}

async function request<T>(ctx: AccountCallContext, call: Call): Promise<AccountReply<T>> {
  const hasBody = call.body !== undefined;
  const init: RequestInit = {
    method: call.method,
    headers: headersOf(ctx, hasBody),
    cache: 'no-store',
    signal: AbortSignal.timeout(ACCOUNT_TIMEOUT_MS),
    ...(hasBody ? { body: JSON.stringify(call.body) } : {}),
  };
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${call.path}`, init);
  } catch {
    throw new AccountUnavailableError();
  }
  const body = (await response.json().catch(() => null)) as T | null;
  return { status: response.status, body, cookies: response.headers.getSetCookie() };
}

type Reply<T> = Promise<AccountReply<T>>;
type Ctx = AccountCallContext;
const json = (method: string, path: string, body?: unknown): Call => ({ method, path, body });
const slugPath = (slug: string): string => `/customer/wishlist/${encodeURIComponent(slug)}`;

export const signUp = (ctx: Ctx, body: { email: string; password: string }): Reply<Account> =>
  request(ctx, json('POST', '/customer/auth/signup', body));
export const signIn = (ctx: Ctx, body: { email: string; password: string }): Reply<Account> =>
  request(ctx, json('POST', '/customer/auth/login', body));
export const signOut = (ctx: Ctx): Reply<null> =>
  request(ctx, json('POST', '/customer/auth/logout'));
// Cierra todas las sesiones de la cuenta, también esta: 204, o 401 si la sesión ya no vale.
export const signOutEverywhere = (ctx: Ctx): Reply<null> =>
  request(ctx, json('POST', '/customer/auth/logout/all'));
export const googleStart = (ctx: Ctx): Reply<{ url: string }> =>
  request(ctx, json('GET', '/customer/auth/google/login'));
export const googleFinish = (
  ctx: Ctx,
  query: string | URLSearchParams
): Reply<{ account: Account }> =>
  request(ctx, json('GET', `/customer/auth/google/callback?${String(query).replace(/^\?/, '')}`));
export const useResetLink = (ctx: Ctx, body: { token: string; password: string }): Reply<null> =>
  request(ctx, json('POST', '/customer/auth/reset', body));
export const getMe = (ctx: Ctx): Reply<Account> => request(ctx, json('GET', '/customer/me'));
export const updateProfile = (ctx: Ctx, body: { name?: string; phone?: string }): Reply<Account> =>
  request(ctx, json('PATCH', '/customer/me', body));
export const changePassword = (
  ctx: Ctx,
  body: { currentPassword: string; newPassword: string }
): Reply<Account> => request(ctx, json('PUT', '/customer/me/password', body));
export const getSavedCart = (ctx: Ctx): Reply<{ lines: CartLine[] }> =>
  request(ctx, json('GET', '/customer/cart'));
export const putSavedCart = (ctx: Ctx, lines: readonly CartLine[]): Reply<{ lines: CartLine[] }> =>
  request(ctx, json('PUT', '/customer/cart', { lines }));
export const listWishlist = (ctx: Ctx): Reply<{ items: CardProduct[] }> =>
  request(ctx, json('GET', '/customer/wishlist'));
export const isSaved = (ctx: Ctx, slug: string): Reply<{ saved: boolean }> =>
  request(ctx, json('GET', slugPath(slug)));
export const saveToWishlist = (ctx: Ctx, slug: string): Reply<{ saved: boolean }> =>
  request(ctx, json('PUT', slugPath(slug)));
export const removeFromWishlist = (ctx: Ctx, slug: string): Reply<null> =>
  request(ctx, json('DELETE', slugPath(slug)));
export const listAccountOrders = (ctx: Ctx, page: number): Reply<OrdersPage> =>
  request(ctx, json('GET', `/customer/orders?page=${String(page)}`));
export const claimOrder = (ctx: Ctx, orderId: string): Reply<{ orderId: string }> =>
  request(ctx, json('POST', '/customer/orders/claim', { orderId }));
export type OrderAccountLink = 'MINE' | 'AVAILABLE' | 'NONE';
export const getOrderAccountLink = (ctx: Ctx, orderId: string): Reply<{ link: OrderAccountLink }> =>
  request(ctx, json('GET', `/customer/orders/${encodeURIComponent(orderId)}/account-link`));

export interface AccountOptions {
  google: boolean;
}

const ANONYMOUS: Ctx = { session: null, oidc: null, clientIp: null };
const isOptions = (value: unknown): value is AccountOptions =>
  typeof (value as AccountOptions | null)?.google === 'boolean';

async function loadOptions(): Promise<AccountOptions> {
  const reply = await request<AccountOptions>(ANONYMOUS, json('GET', '/public/account-options'));
  if (reply.status !== 200 || !isOptions(reply.body)) throw new AccountUnavailableError();
  return reply.body;
}

interface Deps {
  load: () => Promise<AccountOptions>;
  now: () => number;
}

// Caché en memoria de 15 s. Ante un fallo entrega la última lectura válida, o Google apagado.
export function createOptionsStore({ load, now }: Deps) {
  let cached: { data: AccountOptions | null; at: number } | null = null;
  return {
    async get(): Promise<AccountOptions> {
      const t = now();
      if (cached && t - cached.at < OPTIONS_TTL_MS) return cached.data ?? { google: false };
      try {
        cached = { data: await load(), at: t };
      } catch {
        cached = { data: cached?.data ?? null, at: t - OPTIONS_TTL_MS + OPTIONS_RETRY_AFTER_MS };
      }
      return cached.data ?? { google: false };
    },
    reset(): void {
      cached = null;
    },
  };
}

export const optionsStore = createOptionsStore({ load: loadOptions, now: Date.now });
export const accountOptions = (): Promise<AccountOptions> => optionsStore.get();

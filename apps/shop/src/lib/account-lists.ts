import {
  AccountUnavailableError,
  listAccountOrders,
  listWishlist,
  removeFromWishlist,
  saveToWishlist,
  type AccountCallContext,
  type AccountReply,
  type OrdersPage,
} from './account-api';
import { formText } from './form-fields';
import { safeReturn, withReturn } from './return-to';
import type { CardProduct } from './catalog';

export const ORDERS_PAGE_SIZE = 20;

export type ListLoad<T> = { kind: 'ok'; data: T } | { kind: 'expired' } | { kind: 'down' };

async function ask<T>(run: () => Promise<AccountReply<T>>): Promise<AccountReply<T> | null> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AccountUnavailableError) return null;
    throw error;
  }
}

function settle<T>(reply: AccountReply<T> | null): ListLoad<T> {
  if (!reply) return { kind: 'down' };
  if (reply.status === 401) return { kind: 'expired' };
  if (reply.status !== 200 || !reply.body) return { kind: 'down' };
  return { kind: 'ok', data: reply.body };
}

// `?pagina=` como entero desde 1; cualquier otro valor es la página 1.
export function pageNumber(raw: string | null): number {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 1000 ? value : 1;
}

export const totalOrderPages = (total: number): number =>
  Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE));

export async function loadOrders(
  ctx: AccountCallContext,
  page: number
): Promise<ListLoad<OrdersPage>> {
  return settle(await ask(() => listAccountOrders(ctx, page)));
}

export async function loadWishlist(ctx: AccountCallContext): Promise<ListLoad<CardProduct[]>> {
  const loaded = settle(await ask(() => listWishlist(ctx)));
  return loaded.kind === 'ok' ? { kind: 'ok', data: loaded.data.items } : loaded;
}

export interface ListAction {
  to: string;
  /** La API rechazó la sesión: hay que borrar la cookie `cuenta`. */
  expired: boolean;
}

// Suma un parámetro a un destino que puede traer ya su consulta.
export const withParam = (path: string, name: string, value: string): string =>
  `${path}${path.includes('?') ? '&' : '?'}${name}=${value}`;

// Pone `aviso=<código>` en un destino, quitando el que ya trajera y conservando el resto de la consulta.
export function withNotice(path: string, code: string): string {
  const cut = path.indexOf('?');
  const query = new URLSearchParams(cut < 0 ? '' : path.slice(cut + 1));
  query.delete('aviso');
  query.set('aviso', code);
  return `${cut < 0 ? path : path.slice(0, cut)}?${query.toString()}`;
}

const DEFAULT_BACK = '/cuenta/deseos';

async function change(ctx: AccountCallContext, accion: string, slug: string) {
  return ask(() =>
    accion === 'quitar' ? removeFromWishlist(ctx, slug) : saveToWishlist(ctx, slug)
  );
}

// 200 y 204 son éxito; un 422 al guardar es lista llena; el resto (404, 429, 5xx, red) es un error con aviso.
function outcomeTo(back: string, accion: string, status: number | undefined): string {
  if (status === 200 || status === 204) return back;
  if (status === 422 && accion === 'guardar') return withNotice(back, 'lista-llena');
  return withNotice(back, 'lista-error');
}

// POST de /cuenta/deseos (`accion`, `slug`, `volver`): guarda o quita y devuelve a dónde ir.
export async function runWishlistAction(
  ctx: AccountCallContext,
  form: FormData
): Promise<ListAction> {
  const back = safeReturn(formText(form, 'volver') || DEFAULT_BACK);
  const accion = formText(form, 'accion');
  const slug = formText(form, 'slug');
  if (!ctx.session) return { to: withReturn('/cuenta/entrar', back), expired: false };
  if (!slug || (accion !== 'guardar' && accion !== 'quitar')) return { to: back, expired: false };
  const reply = await change(ctx, accion, slug);
  if (reply?.status === 401) {
    return {
      to: withParam(withReturn('/cuenta/entrar', back), 'aviso', 'sesion-vencida'),
      expired: true,
    };
  }
  return { to: outcomeTo(back, accion, reply?.status), expired: false };
}

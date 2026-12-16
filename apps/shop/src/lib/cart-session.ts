import {
  AccountUnavailableError,
  getMe,
  getSavedCart,
  putSavedCart,
  type AccountCallContext,
  type AccountReply,
} from './account-api';
import { ACCOUNT_COOKIE } from './account-cookies';
import { CART_COOKIE, readCart, writeCart, type CartLine } from './cart';
import {
  NOTICE_COOKIE,
  cartOptions,
  cartPost,
  encodeNotice,
  noticeOptions,
  runCartAction,
  CART_ACTIONS,
  type Notice,
} from './cart-actions';
import type { CheckoutRules } from './checkout-rules';
import { localBoPhone } from './phone';

// Carrito de una clienta con sesión (D19): la cuenta es la verdad y la cookie una copia.
interface Jar {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: object): void;
  delete(name: string, options: object): void;
}

export const SAVE_FAILED = 'No pudimos guardar el cambio. Intenta otra vez';

type Saved = { kind: 'ok'; lines: CartLine[] } | { kind: 'expired' } | { kind: 'down' };

async function ask<T>(run: () => Promise<AccountReply<T>>): Promise<AccountReply<T> | null> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AccountUnavailableError) return null;
    throw error;
  }
}

export async function readSaved(ctx: AccountCallContext): Promise<Saved> {
  const reply = await ask(() => getSavedCart(ctx));
  if (reply?.status === 401) return { kind: 'expired' };
  if (reply?.status !== 200 || !reply.body) return { kind: 'down' };
  return { kind: 'ok', lines: reply.body.lines };
}

// Un 401 borra la cookie de sesión: la página sigue sin sesión, con la cookie del carrito.
export const dropSession = (jar: Jar): void => jar.delete(ACCOUNT_COOKIE, { path: '/' });

export interface OpenedCart {
  lines: CartLine[];
  /** Sigue habiendo sesión después de leer. */
  ctx: AccountCallContext | null;
}

// Las líneas que muestra `/carrito`: las de la cuenta (y la cookie al día) o, si no se pueden leer, las de la cookie.
export async function openCart(
  jar: Jar,
  secure: boolean,
  ctx: AccountCallContext | null
): Promise<OpenedCart> {
  const own = readCart(jar.get(CART_COOKIE)?.value);
  if (!ctx) return { lines: own, ctx: null };
  const saved = await readSaved(ctx);
  if (saved.kind === 'expired') {
    dropSession(jar);
    return { lines: own, ctx: null };
  }
  if (saved.kind === 'down') return { lines: own, ctx };
  if (writeCart(saved.lines) !== writeCart(own)) {
    jar.set(CART_COOKIE, writeCart(saved.lines), cartOptions(secure));
  }
  return { lines: saved.lines, ctx };
}

// Nombre y WhatsApp de la cuenta para llenar el formulario de confirmar; vacíos si no los tiene.
export async function accountDraft(
  ctx: AccountCallContext
): Promise<{ name: string; phone: string } | 'expired' | null> {
  const reply = await ask(() => getMe(ctx));
  if (reply?.status === 401) return 'expired';
  if (reply?.status !== 200 || !reply.body) return null;
  const { name, phone } = reply.body;
  return { name: name ?? '', phone: phone ? localBoPhone(phone) : '' };
}

function remember(jar: Jar, secure: boolean, notice: Notice): void {
  jar.set(NOTICE_COOKIE, encodeNotice(notice), noticeOptions(secure));
}

type Saving = 'saved' | 'expired' | 'failed';

async function save(ctx: AccountCallContext, lines: readonly CartLine[]): Promise<Saving> {
  const reply = await ask(() => putSavedCart(ctx, lines));
  if (reply?.status === 401) return 'expired';
  return reply?.status === 200 ? 'saved' : 'failed';
}

async function applyOnAccount(
  form: FormData,
  jar: Jar,
  secure: boolean,
  rules: CheckoutRules | null,
  ctx: AccountCallContext
): Promise<boolean> {
  const { lines } = await openCart(jar, secure, ctx);
  const result = await runCartAction(form, lines, rules);
  const changed = writeCart(result.lines) !== writeCart(lines);
  const saving = changed ? await save(ctx, result.lines) : 'saved';
  if (saving === 'expired') return false;
  if (saving === 'failed') {
    remember(jar, secure, { kind: 'error', text: SAVE_FAILED });
    return true;
  }
  jar.set(CART_COOKIE, writeCart(result.lines), cartOptions(secure));
  remember(jar, secure, result.notice);
  return true;
}

// `cartPost` con sesión: guarda primero en la cuenta y solo si responde 200 cambia la cookie.
export async function cartPostFor(
  form: FormData,
  jar: Jar,
  secure: boolean,
  rules: CheckoutRules | null,
  ctx: AccountCallContext | null
): Promise<boolean> {
  const mine = (CART_ACTIONS as readonly string[]).includes(String(form.get('accion')));
  if (ctx && mine && (await applyOnAccount(form, jar, secure, rules, ctx))) return true;
  if (ctx && mine) dropSession(jar);
  return cartPost(form, jar, secure, rules);
}

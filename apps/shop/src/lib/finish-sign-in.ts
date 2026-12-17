import type { Account, AccountCallContext, AccountReply } from './account-api';
import { ACCOUNT_COOKIE, applyShopCookies, shopCookiesFrom } from './account-cookies';
import { CART_COOKIE, readCart, writeCart, type CartLine, type CartRules } from './cart';
import { cartOptions } from './cart-actions';
import { mergeCarts } from './cart-merge';
import { RECENT_COOKIE, readRecent } from './recent-orders';
import { safeReturn, withReturn } from './return-to';

// Lo que `finishSignIn` usa del cliente de la API; las pruebas lo reemplazan.
export interface SignInApi {
  getSavedCart(ctx: AccountCallContext): Promise<AccountReply<{ lines: CartLine[] }>>;
  putSavedCart(ctx: AccountCallContext, lines: readonly CartLine[]): Promise<AccountReply<unknown>>;
  claimOrder(ctx: AccountCallContext, orderId: string): Promise<AccountReply<unknown>>;
}

interface Jar {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: object): void;
  delete(name: string, options: object): void;
}

export interface FinishInput {
  cookies: Jar;
  api: SignInApi;
  ctx: AccountCallContext;
  /** Los `Set-Cookie` que dio la API al abrir la sesión. */
  setCookies: readonly string[];
  account: Pick<Account, 'profileComplete'>;
  volver: string | null | undefined;
  rules: CartRules | null;
  secure: boolean;
}

// Un paso que falla se anota sin datos personales y no corta los siguientes.
async function step(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch {
    console.error(`finishSignIn: falló el paso «${name}»`);
  }
}

async function mergeCart(input: FinishInput, ctx: AccountCallContext): Promise<boolean> {
  const { api, cookies, rules, secure } = input;
  const saved = await api.getSavedCart(ctx);
  if (saved.status !== 200) return false;
  const merged = mergeCarts(
    saved.body?.lines ?? [],
    readCart(cookies.get(CART_COOKIE)?.value),
    rules
  );
  await api.putSavedCart(ctx, merged.lines);
  cookies.set(CART_COOKIE, writeCart(merged.lines), cartOptions(secure));
  return merged.dropped.length > 0;
}

// Reclama todos los pedidos que recuerda el navegador a la vez: uno que falla no frena a los demás.
async function claimRecent(input: FinishInput, ctx: AccountCallContext): Promise<void> {
  const ids = readRecent(input.cookies.get(RECENT_COOKIE)?.value, Date.now());
  await Promise.allSettled(ids.map((id) => input.api.claimOrder(ctx, id)));
}

const withNotice = (destination: string): string =>
  destination === '/carrito' ? '/carrito?aviso=carrito-fuera' : destination;

// Guarda la sesión, junta los carritos, reclama los pedidos del navegador y devuelve a dónde ir.
export async function finishSignIn(input: FinishInput): Promise<string> {
  const mine = shopCookiesFrom(input.setCookies, { secure: input.secure });
  await step('sesión', () => Promise.resolve(applyShopCookies(input.cookies, mine)));
  const session = mine.find((cookie) => cookie.name === ACCOUNT_COOKIE)?.value ?? input.ctx.session;
  const ctx = { ...input.ctx, session };
  let dropped = false;
  await step('carrito', async () => {
    dropped = await mergeCart(input, ctx);
  });
  await step('reclamo', () => claimRecent(input, ctx));
  const destination = safeReturn(input.volver);
  const target = dropped ? withNotice(destination) : destination;
  if (input.account.profileComplete) return target;
  return withReturn('/cuenta/perfil', target);
}

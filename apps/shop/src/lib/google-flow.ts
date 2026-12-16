import {
  AccountUnavailableError,
  googleFinish,
  googleStart,
  type AccountReply,
} from './account-api';
import {
  ACCOUNT_COOKIE,
  GOOGLE_COOKIE,
  RETURN_COOKIE,
  applyShopCookies,
  shopCookiesFrom,
  shopOptions,
} from './account-cookies';
import { liveSignInApi, type CredentialsPage } from './credentials-post';
import { checkoutRules } from './checkout-rules';
import { finishSignIn } from './finish-sign-in';
import { safeReturn } from './return-to';

// La entrada y el regreso duran 10 minutos, igual que la transacción en la API.
const TEN_MINUTES = 600;
const FAILED = '/cuenta/entrar?aviso=google-error';
const UNVERIFIED = '/cuenta/entrar?aviso=google-sin-verificar';

const contextOf = (page: CredentialsPage) => ({
  session: page.cookies.get(ACCOUNT_COOKIE)?.value ?? null,
  oidc: page.cookies.get(GOOGLE_COOKIE)?.value ?? null,
  clientIp: page.locals.clientIp,
});

const secureOf = (page: CredentialsPage): boolean => page.url.protocol === 'https:';

function forgetGoogle(page: CredentialsPage): void {
  page.cookies.delete(GOOGLE_COOKIE, { path: '/' });
  page.cookies.delete(RETURN_COOKIE, { path: '/' });
}

async function ask<T>(run: () => Promise<AccountReply<T>>): Promise<AccountReply<T> | null> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AccountUnavailableError) return null;
    throw error;
  }
}

// Paso 1: guarda el destino y la transacción, y devuelve la dirección de Google (o un aviso).
export async function startGoogle(page: CredentialsPage, form: FormData): Promise<string> {
  const reply = await ask(() => googleStart(contextOf(page)));
  const url = reply?.status === 200 ? reply.body?.url : null;
  if (!reply || !url) return FAILED;
  const secure = secureOf(page);
  applyShopCookies(page.cookies, shopCookiesFrom(reply.cookies, { secure }));
  const volver = safeReturn(String(form.get('volver') ?? ''));
  page.cookies.set(RETURN_COOKIE, volver, shopOptions(secure, TEN_MINUTES));
  return url;
}

// Paso 2: termina la entrada en la API y devuelve a dónde ir.
export async function finishGoogle(page: CredentialsPage): Promise<string> {
  const ctx = contextOf(page);
  const volver = page.cookies.get(RETURN_COOKIE)?.value ?? null;
  const reply = await ask(() => googleFinish(ctx, page.url.search));
  forgetGoogle(page);
  if (reply?.status === 403) return UNVERIFIED;
  if (reply?.status !== 200 || !reply.body?.account) return FAILED;
  return finishSignIn({
    cookies: page.cookies,
    api: liveSignInApi,
    ctx,
    setCookies: reply.cookies,
    account: reply.body.account,
    volver,
    rules: await checkoutRules(),
    secure: secureOf(page),
  });
}

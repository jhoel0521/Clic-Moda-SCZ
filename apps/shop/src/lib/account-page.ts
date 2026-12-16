import {
  AccountUnavailableError,
  getMe,
  type Account,
  type AccountCallContext,
} from './account-api';
import { ACCOUNT_COOKIE } from './account-cookies';
import { withReturn } from './return-to';

// Lo que `loadAccount` usa de `Astro`; el contenedor de pruebas lo reemplaza.
export interface AccountPageContext {
  cookies: {
    get(name: string): { value: string } | undefined;
    delete(name: string, options: object): void;
  };
  locals: { clientIp: string | null };
  redirect(path: string, status?: number): Response;
}

export type LoadedAccount =
  { account: Account; ctx: AccountCallContext } | { unavailable: true } | Response;

// Las páginas que piden el perfil completo (D3).
const NEEDS_PROFILE: readonly string[] = [
  '/cuenta',
  '/cuenta/datos',
  '/cuenta/pedidos',
  '/cuenta/deseos',
];

export const isUnavailable = (loaded: LoadedAccount): loaded is { unavailable: true } =>
  !(loaded instanceof Response) && 'unavailable' in loaded;

export const contextOf = (
  page: Pick<AccountPageContext, 'cookies' | 'locals'>
): AccountCallContext => ({
  session: page.cookies.get(ACCOUNT_COOKIE)?.value ?? null,
  oidc: null,
  clientIp: page.locals.clientIp,
});

async function readAccount(ctx: AccountCallContext) {
  try {
    return await getMe(ctx);
  } catch (error) {
    if (error instanceof AccountUnavailableError) return null;
    throw error;
  }
}

// Abre la cuenta de la página: sin cookie, a entrar; con 401, borra la cookie y a entrar; sin API, avisa.
export async function loadAccount(page: AccountPageContext, path: string): Promise<LoadedAccount> {
  const ctx = contextOf(page);
  if (!ctx.session) return page.redirect(withReturn('/cuenta/entrar', path), 303);
  const reply = await readAccount(ctx);
  if (!reply) return { unavailable: true };
  if (reply.status === 401) {
    page.cookies.delete(ACCOUNT_COOKIE, { path: '/' });
    return page.redirect(`${withReturn('/cuenta/entrar', path)}&aviso=sesion-vencida`, 303);
  }
  if (reply.status !== 200 || !reply.body) return { unavailable: true };
  if (!reply.body.profileComplete && NEEDS_PROFILE.includes(path)) {
    return page.redirect(withReturn('/cuenta/perfil', path), 303);
  }
  return { account: reply.body, ctx };
}

// Toda página de cuenta es privada: no se guarda en cachés compartidas ni se indexa.
export function markPrivate(response: { headers: Headers }): void {
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Robots-Tag', 'noindex');
}

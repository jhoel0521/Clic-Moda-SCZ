import {
  AccountUnavailableError,
  claimOrder,
  getSavedCart,
  putSavedCart,
  signIn,
  signUp,
  type Account,
  type AccountCallContext,
  type AccountReply,
} from './account-api';
import { contextOf } from './account-page';
import { checkoutRules } from './checkout-rules';
import { finishSignIn, type SignInApi } from './finish-sign-in';
import { formRaw, formText, issuesByField } from './form-fields';

// Lo que el POST de entrar y de crear usan de `Astro`.
export interface CredentialsPage {
  cookies: {
    get(name: string): { value: string } | undefined;
    set(name: string, value: string, options: object): void;
    delete(name: string, options: object): void;
  };
  locals: { clientIp: string | null };
  url: URL;
}

export type CredentialsKind = 'entrar' | 'crear';

export interface CredentialsView {
  email: string;
  /** Aviso general arriba del formulario. */
  banner: string | null;
  emailError: string | null;
  passwordError: string | null;
}

export type CredentialsResult =
  { kind: 'redirect'; to: string } | { kind: 'repaint'; view: CredentialsView };

export const EMPTY_VIEW: CredentialsView = {
  email: '',
  banner: null,
  emailError: null,
  passwordError: null,
};

export const liveSignInApi: SignInApi = { getSavedCart, putSavedCart, claimOrder };

const WRONG = 'El correo o la contraseña no coinciden';
const BUSY = 'Hiciste varios intentos seguidos. Intenta de nuevo en unos minutos';
const DOWN = 'No pudimos abrir la cuenta ahora. Intenta en unos segundos';

const repaint = (email: string, over: Partial<CredentialsView>): CredentialsResult => ({
  kind: 'repaint',
  view: { ...EMPTY_VIEW, email, ...over },
});

function explain(kind: CredentialsKind, email: string, reply: AccountReply<unknown>) {
  if (reply.status === 401) return repaint(email, { banner: WRONG });
  if (reply.status === 429) return repaint(email, { banner: BUSY });
  const issues = issuesByField(reply.body);
  if (reply.status === 422 && (issues['email'] || issues['password'])) {
    return repaint(email, {
      emailError: issues['email'] ?? null,
      passwordError: issues['password'] ?? null,
    });
  }
  const what = kind === 'entrar' ? 'entrar' : 'crear tu cuenta';
  return repaint(email, { banner: `No pudimos ${what}. Intenta otra vez` });
}

async function call(kind: CredentialsKind, ctx: AccountCallContext, form: FormData) {
  const credentials = { email: formText(form, 'correo'), password: formRaw(form, 'clave') };
  return (kind === 'entrar' ? signIn : signUp)(ctx, credentials);
}

async function finish(
  page: CredentialsPage,
  form: FormData,
  ctx: AccountCallContext,
  reply: AccountReply<Account>
): Promise<CredentialsResult> {
  const to = await finishSignIn({
    cookies: page.cookies,
    api: liveSignInApi,
    ctx,
    setCookies: reply.cookies,
    account: reply.body as Account,
    volver: formText(form, 'volver') || page.url.searchParams.get('volver'),
    rules: await checkoutRules(),
    secure: page.url.protocol === 'https:',
  });
  return { kind: 'redirect', to };
}

// POST de /cuenta/entrar y /cuenta/crear: llama a la API y termina la entrada con `finishSignIn`.
export async function submitCredentials(
  page: CredentialsPage,
  form: FormData,
  kind: CredentialsKind
): Promise<CredentialsResult> {
  const email = formText(form, 'correo');
  const ctx = contextOf(page);
  let reply: AccountReply<Account>;
  try {
    reply = await call(kind, ctx, form);
  } catch (error) {
    if (error instanceof AccountUnavailableError) return repaint(email, { banner: DOWN });
    throw error;
  }
  const done = (reply.status === 200 || reply.status === 201) && reply.body;
  return done ? finish(page, form, ctx, reply) : explain(kind, email, reply);
}

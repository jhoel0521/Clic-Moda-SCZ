import {
  AccountUnavailableError,
  changePassword,
  updateProfile,
  type AccountCallContext,
  type AccountReply,
} from './account-api';
import { applyShopCookies, shopCookiesFrom } from './account-cookies';
import { formRaw, formText, issuesByField } from './form-fields';
import { toE164Bo } from './phone';

export interface DataErrors {
  name?: string;
  phone?: string;
  banner?: string;
}

export interface DataView {
  name: string;
  phone: string;
  errors: DataErrors;
}

export interface PasswordErrors {
  current?: string;
  next?: string;
  banner?: string;
}

const SAVE_FAILED = 'No pudimos guardar tus datos. Intenta otra vez';
const PASSWORD_FAILED = 'No pudimos cambiar tu contraseña. Intenta otra vez';

export type DataOutcome =
  { kind: 'saved' } | { kind: 'expired' } | { kind: 'view'; view: DataView };

async function ask<T>(run: () => Promise<AccountReply<T>>): Promise<AccountReply<T> | null> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AccountUnavailableError) return null;
    throw error;
  }
}

function localErrors(name: string, e164: string | null): DataErrors {
  return {
    ...(name ? {} : { name: 'Escribe tu nombre' }),
    ...(e164 ? {} : { phone: 'Escribe tu WhatsApp de 8 dígitos' }),
  };
}

function explainData(view: DataView, reply: AccountReply<unknown> | null): DataOutcome {
  const issues = issuesByField(reply?.body);
  const errors: DataErrors =
    issues['name'] || issues['phone']
      ? { name: issues['name'], phone: issues['phone'] }
      : { banner: SAVE_FAILED };
  return { kind: 'view', view: { ...view, errors } };
}

// Guarda nombre y WhatsApp (`nombre`, `whatsapp`). Un error conserva lo escrito.
export async function saveData(ctx: AccountCallContext, form: FormData): Promise<DataOutcome> {
  const name = formText(form, 'nombre');
  const phone = formText(form, 'whatsapp');
  const e164 = toE164Bo(phone);
  const errors = localErrors(name, e164);
  const view: DataView = { name, phone, errors };
  if (errors.name || errors.phone) return { kind: 'view', view };
  const reply = await ask(() => updateProfile(ctx, { name, phone: e164 ?? '' }));
  if (reply?.status === 200) return { kind: 'saved' };
  if (reply?.status === 401) return { kind: 'expired' };
  return explainData(view, reply);
}

export type PasswordOutcome =
  { kind: 'changed' } | { kind: 'expired' } | { kind: 'errors'; errors: PasswordErrors };

interface CookieJar {
  set(name: string, value: string, options: object): void;
  delete(name: string, options: object): void;
}

function explainPassword(reply: AccountReply<unknown> | null): PasswordOutcome {
  const issues = issuesByField(reply?.body);
  const current = issues['currentPassword'];
  const next = issues['newPassword'];
  if (current || next) return { kind: 'errors', errors: { current, next } };
  return { kind: 'errors', errors: { banner: PASSWORD_FAILED } };
}

// Cambia la contraseña (`actual`, `nueva`) y reemplaza la cookie de sesión por la nueva.
export async function savePassword(
  ctx: AccountCallContext,
  form: FormData,
  jar: CookieJar,
  secure: boolean
): Promise<PasswordOutcome> {
  const body = { currentPassword: formRaw(form, 'actual'), newPassword: formRaw(form, 'nueva') };
  const reply = await ask(() => changePassword(ctx, body));
  if (reply?.status === 401) return { kind: 'expired' };
  if (reply?.status !== 200) return explainPassword(reply);
  applyShopCookies(jar, shopCookiesFrom(reply.cookies, { secure }));
  return { kind: 'changed' };
}

import { putSavedCart, type AccountCallContext } from './account-api';
import { CART_COOKIE, type CartLine } from './cart';
import { cartOptions } from './cart-actions';
import type { CheckoutRules } from './checkout-rules';
import {
  OrdersUnavailableError,
  placeWebOrder,
  type OrderReply,
  type WebOrderBody,
} from './orders';
import { toE164Bo } from './phone';
import { RECENT_COOKIE, RECENT_MAX_AGE, addRecent } from './recent-orders';

export const GENERIC_ERROR = 'No pudimos confirmar tu pedido';

export type DeliveryMode = 'DELIVERY' | 'PICKUP';

// Aviso arriba del formulario cuando la API rechaza el pedido o no responde.
export interface Banner {
  text: string;
  /** Ofrece «Reintentar» con la misma clave. */
  retry: boolean;
  /** Suma el enlace al chat de la tienda (o a Contacto si no hay número). */
  chat: boolean;
}

export interface DraftErrors {
  name?: string;
  phone?: string;
  mode?: string;
  /** Problemas de `lines[i].*` por posición de la línea. */
  lines: Record<number, string>;
  banner?: Banner;
}

// Lo que la clienta escribió, para volver a pintar el formulario.
export interface Draft {
  clave: string;
  name: string;
  phone: string;
  mode: DeliveryMode | '';
  errors: DraftErrors;
}

export type Confirmation =
  { kind: 'redirect'; linkCode: string } | { kind: 'repaint'; draft: Draft };

interface Jar {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: object): void;
  delete(name: string, options: object): void;
}

export interface CheckoutContext {
  jar: Jar;
  secure: boolean;
  lines: CartLine[];
  ref: string | null;
  clientIp: string | null;
  rules: CheckoutRules | null;
  /** La sesión de la clienta, si la hay: el pedido nace en su cuenta. */
  account?: AccountCallContext | null;
}

const KEY_FORMAT = /^[A-Za-z0-9-]{8,64}$/;
const text = (form: FormData, field: string): string => String(form.get(field) ?? '').trim();

export function readDraft(form: FormData): Draft {
  const clave = text(form, 'clave');
  const mode = text(form, 'modalidad');
  return {
    clave: KEY_FORMAT.test(clave) ? clave : crypto.randomUUID(),
    name: text(form, 'nombre'),
    phone: text(form, 'whatsapp'),
    mode: mode === 'DELIVERY' || mode === 'PICKUP' ? mode : '',
    errors: { lines: {} },
  };
}

// Problemas que se detectan sin llamar a la API.
export function localErrors(draft: Draft): DraftErrors | null {
  const errors: DraftErrors = { lines: {} };
  if (!draft.name) errors.name = 'Escribe tu nombre';
  if (!toE164Bo(draft.phone)) errors.phone = 'Escribe tu WhatsApp de 8 dígitos';
  if (!draft.mode) errors.mode = 'Elige cómo quieres recibir tu pedido';
  return errors.name || errors.phone || errors.mode ? errors : null;
}

// Con sesión, vaciar el carrito de la cuenta no puede romper el pedido ya creado.
async function emptyAccountCart(account: AccountCallContext): Promise<void> {
  try {
    await putSavedCart(account, []);
  } catch {
    console.error('confirmar: no se pudo vaciar el carrito de la cuenta');
  }
}

// Un pedido creado se suma a los que recuerda el navegador (30 días cada uno) y vacía el carrito solo si quedó apartado o apartándose.
async function accept(
  reply: Extract<OrderReply, { ok: true }>,
  ctx: CheckoutContext
): Promise<Confirmation> {
  const { id, linkCode, status } = reply.order;
  const recent = addRecent(ctx.jar.get(RECENT_COOKIE)?.value, id, Date.now());
  ctx.jar.set(RECENT_COOKIE, recent, { ...cartOptions(ctx.secure), maxAge: RECENT_MAX_AGE });
  if (status === 'RESERVED' || status === 'RESERVING') {
    ctx.jar.delete(CART_COOKIE, { path: '/' });
    if (ctx.account?.session) await emptyAccountCart(ctx.account);
  }
  return { kind: 'redirect', linkCode };
}

const banner = (text: string, retry = false, chat = false): Banner => ({ text, retry, chat });

function repaint(draft: Draft, errors: Partial<DraftErrors>): Confirmation {
  return { kind: 'repaint', draft: { ...draft, errors: { lines: {}, ...errors } } };
}

interface Issue {
  field?: string;
  message?: string;
}

// Cada problema de `customer.*` va a su campo y cada `lines[i].*` a su línea; el resto, al aviso general.
function fromIssues(draft: Draft, issues: Issue[]): Confirmation {
  const errors: DraftErrors = { lines: {} };
  for (const { field = '', message = GENERIC_ERROR } of issues) {
    const index = /^lines\[(\d+)\]/.exec(field)?.[1];
    if (field === 'customer.name') errors.name = message;
    else if (field === 'customer.phone') errors.phone = message;
    else if (index !== undefined) errors.lines[Number(index)] = message;
    else errors.banner = banner(message, true);
  }
  return repaint(draft, errors);
}

const pairsOf = (rules: CheckoutRules | null): string =>
  rules ? `${rules.maxPairs} pares` : 'pares';
const PAIR_CAP = (rules: CheckoutRules | null): string =>
  `Este número ya tiene el máximo de ${pairsOf(rules)} apartados a la vez. Intenta más tarde o escríbenos por WhatsApp`;
const ACCOUNT_PAIR_CAP = (rules: CheckoutRules | null): string =>
  `Tu cuenta ya tiene el máximo de ${pairsOf(rules)} apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp`;

function conflict(draft: Draft, code: string, rules: CheckoutRules | null): Confirmation {
  if (code === 'PAIR_LIMIT_EXCEEDED')
    return repaint(draft, { banner: banner(PAIR_CAP(rules), false, true) });
  if (code === 'ACCOUNT_PAIR_LIMIT_EXCEEDED')
    return repaint(draft, { banner: banner(ACCOUNT_PAIR_CAP(rules), false, true) });
  if (code === 'WEB_HOLD_LIMIT_REACHED') {
    const text =
      'Hay muchos pedidos en este momento. Intenta en unos minutos o escríbenos por WhatsApp';
    return repaint(draft, { banner: banner(text, false, true) });
  }
  if (code === 'ORDER_IDEMPOTENCY_CONFLICT') {
    const text = 'Tu carrito cambió. Revisa tu pedido y confirma otra vez';
    return {
      kind: 'repaint',
      draft: { ...draft, clave: crypto.randomUUID(), errors: { lines: {}, banner: banner(text) } },
    };
  }
  return repaint(draft, { banner: banner(GENERIC_ERROR, true) });
}

interface ErrorBody {
  error?: string;
  issues?: Issue[];
}

// Qué ve la clienta según lo que respondió la API (D12, tabla de «Confirmar»). La clave solo cambia con el conflicto.
export function explain(
  reply: OrderReply | null,
  draft: Draft,
  rules: CheckoutRules | null
): Confirmation {
  if (!reply || reply.ok) return repaint(draft, { banner: banner(GENERIC_ERROR, true) });
  const body = (reply.body ?? {}) as ErrorBody;
  if (reply.status === 422 && body.issues?.length) return fromIssues(draft, body.issues);
  if (reply.status === 409) return conflict(draft, body.error ?? '', rules);
  if (reply.status === 429) {
    return repaint(draft, {
      banner: banner('Hiciste varios pedidos seguidos. Intenta de nuevo en unos minutos'),
    });
  }
  return repaint(draft, { banner: banner(GENERIC_ERROR, true) });
}

function bodyFor(draft: Draft, ctx: CheckoutContext): WebOrderBody {
  const body: WebOrderBody = {
    customer: { phone: toE164Bo(draft.phone) ?? '', name: draft.name },
    lines: ctx.lines.map(({ sku, units }) => ({ sku, units })),
    deliveryMode: draft.mode as DeliveryMode,
  };
  return ctx.ref ? { ...body, ref: ctx.ref } : body;
}

async function send(draft: Draft, ctx: CheckoutContext): Promise<OrderReply | null> {
  try {
    return await placeWebOrder(
      bodyFor(draft, ctx),
      draft.clave,
      ctx.clientIp,
      ctx.account?.session ?? null
    );
  } catch (error) {
    if (error instanceof OrdersUnavailableError) return null;
    throw error;
  }
}

export async function confirmOrder(form: FormData, ctx: CheckoutContext): Promise<Confirmation> {
  const draft = readDraft(form);
  const errors = localErrors(draft);
  if (errors) return { kind: 'repaint', draft: { ...draft, errors } };
  const reply = await send(draft, ctx);
  if (reply?.ok) return accept(reply, ctx);
  return explain(reply, draft, ctx.rules);
}

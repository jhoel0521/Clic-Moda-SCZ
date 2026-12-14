import { CART_COOKIE, type CartLine } from './cart';
import { cartOptions } from './cart-actions';
import {
  OrdersUnavailableError,
  placeWebOrder,
  type OrderReply,
  type WebOrderBody,
} from './orders';
import { toE164Bo } from './phone';

export const LAST_ORDER_COOKIE = 'ultimo_pedido';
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

export type Confirmation = { kind: 'redirect'; id: string } | { kind: 'repaint'; draft: Draft };

interface Jar {
  set(name: string, value: string, options: object): void;
  delete(name: string, options: object): void;
}

export interface CheckoutContext {
  jar: Jar;
  secure: boolean;
  lines: CartLine[];
  ref: string | null;
  clientIp: string | null;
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

// Un pedido creado se recuerda 7 días y vacía el carrito solo si quedó apartado o apartándose.
function accept(reply: Extract<OrderReply, { ok: true }>, ctx: CheckoutContext): Confirmation {
  const { id, status } = reply.order;
  ctx.jar.set(LAST_ORDER_COOKIE, id, { ...cartOptions(ctx.secure), maxAge: 604800 });
  if (status === 'RESERVED' || status === 'RESERVING') ctx.jar.delete(CART_COOKIE, { path: '/' });
  return { kind: 'redirect', id };
}

function rejected(draft: Draft, banner: Banner): Confirmation {
  return { kind: 'repaint', draft: { ...draft, errors: { lines: {}, banner } } };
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
    return await placeWebOrder(bodyFor(draft, ctx), draft.clave, ctx.clientIp);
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
  return rejected(draft, { text: GENERIC_ERROR, retry: true, chat: false });
}

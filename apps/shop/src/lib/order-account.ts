import {
  claimOrder,
  getOrderAccountLink,
  type AccountCallContext,
  type OrderAccountLink,
} from './account-api';
import { withNotice } from './account-lists';
import { withReturn } from './return-to';

export type LinkState = OrderAccountLink;
export type AddResult = 'ADDED' | 'NOT_ADDED' | 'SESSION_EXPIRED';

const STATES: readonly string[] = ['MINE', 'AVAILABLE', 'NONE'];

// Si el pedido se puede agregar a la cuenta. Cualquier falla (sin sesión, API caída, respuesta rara) da
// `NONE`: la página sale sin el bloque y no cuenta nada de nadie.
export async function orderLinkState(ctx: AccountCallContext, orderId: string): Promise<LinkState> {
  if (!ctx.session) return 'NONE';
  try {
    const reply = await getOrderAccountLink(ctx, orderId);
    const link = reply.body?.link;
    return reply.status === 200 && link && STATES.includes(link) ? link : 'NONE';
  } catch {
    return 'NONE';
  }
}

// Agrega el pedido a la cuenta con `claimOrder`. Una sesión vencida se distingue de cualquier otro fallo.
export async function addOrder(ctx: AccountCallContext, orderId: string): Promise<AddResult> {
  if (!ctx.session) return 'SESSION_EXPIRED';
  try {
    const reply = await claimOrder(ctx, orderId);
    if (reply.status === 401) return 'SESSION_EXPIRED';
    return reply.status === 200 ? 'ADDED' : 'NOT_ADDED';
  } catch {
    return 'NOT_ADDED';
  }
}

// A dónde vuelve la clienta después de tocar «Agregar a mi cuenta». Con la sesión vencida va a entrar y
// regresa a la página del pedido, que sigue ofreciendo el botón.
export function afterAdd(result: AddResult, path: string): string {
  if (result === 'ADDED') return path;
  if (result === 'NOT_ADDED') return withNotice(path, 'pedido-no-agregado');
  return `${withReturn('/cuenta/entrar', path)}&aviso=sesion-vencida`;
}

import type { APIRoute } from 'astro';
import { proxyLive } from '../../../lib/order-live-proxy';

// Los avisos del pedido se piden a la tienda, nunca a la API: navegador → tienda (esta ruta) → API.
export const GET: APIRoute = ({ params, locals, request }) =>
  proxyLive({ id: params.id ?? '', clientIp: locals.clientIp, signal: request.signal });

import { apiCookieHeader } from './account-cookies';
import { apiBase } from './api-server';
import type { DeliveryStatus, OrderStatus } from './order-status';

// Vista pública de un pedido (GET /public/orders/:id): sin teléfono, nombres ni datos del pago.
export interface PublicOrderLine {
  lineNo: number;
  productName: string;
  slug: string | null;
  size: string | null;
  color: string | null;
  sku: string;
  units: number;
  priceCents: number;
  status: string;
  photo: { alt: string; thumb: string; card: string } | null;
}

export interface PublicOrder {
  id: string;
  code: string;
  // El código del enlace corto (`/pedido/<linkCode>`): no se puede adivinar.
  linkCode: string;
  status: OrderStatus;
  deliveryMode: 'DELIVERY' | 'PICKUP';
  // Opcional para leer una API anterior; ausente = por preparar.
  deliveryStatus?: DeliveryStatus;
  totalCents: number;
  expiresAt: string | null;
  createdAt: string;
  lines: PublicOrderLine[];
}

export interface WebOrderBody {
  customer: { phone: string; name: string };
  lines: { sku: string; units: number }[];
  deliveryMode: 'DELIVERY' | 'PICKUP';
  ref?: string;
}

export type OrderReply =
  { ok: true; status: number; order: PublicOrder } | { ok: false; status: number; body: unknown };

// Cubre la espera de 5 s de la API al crear.
export const PLACE_TIMEOUT_MS = 8_000;
export const READ_TIMEOUT_MS = 8_000;

export class OrdersUnavailableError extends Error {
  constructor() {
    super('La API de pedidos no responde');
    this.name = 'OrdersUnavailableError';
  }
}

// Solo manda X-Forwarded-For si la tienda conoce la IP de la clienta.
const forwarded = (clientIp: string | null): Record<string, string> =>
  clientIp ? { 'X-Forwarded-For': clientIp } : {};

async function send(url: string, init: RequestInit, timeoutMs: number): Promise<OrderReply> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new OrdersUnavailableError();
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) return { ok: false, status: response.status, body };
  return { ok: true, status: response.status, order: body as PublicOrder };
}

export function placeWebOrder(
  body: WebOrderBody,
  key: string,
  clientIp: string | null,
  session: string | null = null
): Promise<OrderReply> {
  const cookie = apiCookieHeader({ session });
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': key,
    ...forwarded(clientIp),
    // Con sesión, el pedido nace en la cuenta; sin ella (o con una cookie desconocida) nace sin cuenta.
    ...(cookie ? { cookie } : {}),
  };
  const init = { method: 'POST', headers, body: JSON.stringify(body) };
  return send(`${apiBase()}/public/orders`, init, PLACE_TIMEOUT_MS);
}

// Sin caché. Un id que la API no reconoce (404) da null.
export async function getPublicOrder(
  id: string,
  clientIp: string | null
): Promise<OrderReply | null> {
  const init = { headers: forwarded(clientIp), cache: 'no-store' } as const;
  const reply = await send(
    `${apiBase()}/public/orders/${encodeURIComponent(id)}`,
    init,
    READ_TIMEOUT_MS
  );
  return !reply.ok && reply.status === 404 ? null : reply;
}

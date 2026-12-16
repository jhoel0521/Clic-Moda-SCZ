import type { APIRoute } from 'astro';
import { callApi, fetchRaw } from '../../lib/api-server';
import { allowed, isAttachmentDownload, isRawPath } from '../../lib/proxy-paths';

const MEDIA_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'etag',
  'content-disposition',
  'x-content-type-options',
  'content-security-policy',
];

// Un adjunto del chat nunca se interpreta ni se ejecuta en el navegador, lo mande o no la API:
// el tipo y la política son siempre los del panel; caché y disposición, los de la API si los trae.
const ATTACHMENT_CSP = "default-src 'none'; sandbox";

function applyAttachmentHeaders(out: Headers): void {
  if (!out.has('cache-control')) out.set('cache-control', 'private, no-store');
  if (!out.has('content-disposition')) out.set('content-disposition', 'inline');
  out.set('x-content-type-options', 'nosniff');
  out.set('content-security-policy', ATTACHMENT_CSP);
}

// La clave de idempotencia de un movimiento de stock debe llegar tal cual a la API.
const idempotencyHeader = (request: Request): Record<string, string> => {
  const key = request.headers.get('idempotency-key');
  return key ? { 'Idempotency-Key': key } : {};
};

const hasBody = (method: string): boolean => !['GET', 'HEAD', 'DELETE'].includes(method);

// Reenvía imágenes, el envío del simulador y los adjuntos (multipart de ida, bytes de vuelta) con el token de la sesión.
async function forwardMedia(path: string, request: Request, token: string | undefined): Promise<Response> {
  const headers: Record<string, string> = {};
  for (const name of ['content-type', 'if-none-match']) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  const body = hasBody(request.method) ? await request.arrayBuffer() : undefined;
  const search = new URL(request.url).search;
  const upstream = await fetchRaw(`/${path}${search}`, { method: request.method, token, headers, body });
  const out = new Headers();
  for (const name of MEDIA_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  if (isAttachmentDownload(path)) applyAttachmentHeaders(out);
  const empty = upstream.status === 204 || upstream.status === 304;
  return new Response(empty ? null : upstream.body, { status: upstream.status, headers: out });
}

// Reenvía la petición a la API añadiendo el token de la sesión (que el navegador no ve).
const forward: APIRoute = async ({ params, request, locals }) => {
  const path = params.path ?? '';
  if (!allowed(path)) return Response.json({ message: 'Ruta no permitida' }, { status: 404 });
  if (isRawPath(path)) return forwardMedia(path, request, locals.session?.token);
  const url = new URL(request.url);
  const body = hasBody(request.method) ? await request.json().catch(() => undefined) : undefined;
  const result = await callApi(`/${path}${url.search}`, {
    method: request.method,
    token: locals.session?.token,
    body,
    headers: idempotencyHeader(request),
  });
  if (result.status === 204 || result.body === null) return new Response(null, { status: result.status });
  return Response.json(result.body, { status: result.status });
};

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;

import { apiBase } from './api-server';

// La ruta `/pedido/<id>/vivo` (D6): pasa al navegador los avisos de la API en cuanto llegan. El plazo cubre
// solo hasta las cabeceras; `AbortSignal.timeout` cortaría el flujo a los 8 s.
export const LIVE_HEADERS_TIMEOUT_MS = 8_000;

export interface LiveRequest {
  /** El id o el código de enlace que trae la dirección. */
  id: string;
  clientIp: string | null;
  /** El `request.signal` de la ruta: se aborta cuando la clienta cierra la página. */
  signal: AbortSignal;
  /** Solo para pruebas. */
  base?: string;
  timeoutMs?: number;
}

const PRIVATE = {
  'Cache-Control': 'no-store, no-transform',
  'X-Robots-Tag': 'noindex',
  'Referrer-Policy': 'no-referrer',
} as const;
const STREAM_HEADERS = {
  ...PRIVATE,
  'Content-Type': 'text/event-stream',
  'X-Accel-Buffering': 'no',
} as const;
// Estos códigos de la API salen tal cual; cualquier otro error es un 503.
const PASSED = [404, 429, 503];

const failure = (status: number): Response => new Response(null, { status, headers: PRIVATE });

// Pasa cada trozo tal cual. Cerrar la página (`cancel`) cierra la conexión con la API.
function relay(body: ReadableStream<Uint8Array>, stop: () => void): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          stop();
          controller.close();
        } else {
          controller.enqueue(value);
        }
      } catch {
        // La API se cortó: el navegador ve el fin del flujo y reconecta por su cuenta.
        stop();
        controller.close();
      }
    },
    cancel() {
      stop();
      void reader.cancel().catch(() => undefined);
    },
  });
}

// Pide el flujo a la API; null si no hay cabeceras (API caída, plazo vencido o clienta que ya se fue).
async function openUpstream(request: LiveRequest, signal: AbortSignal): Promise<Response | null> {
  const { id, clientIp, base = apiBase() } = request;
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  if (clientIp) headers['X-Forwarded-For'] = clientIp;
  try {
    return await fetch(`${base}/public/orders/${encodeURIComponent(id)}/live`, {
      headers,
      cache: 'no-store',
      signal,
    });
  } catch {
    return null;
  }
}

export async function proxyLive(request: LiveRequest): Promise<Response> {
  const { signal, timeoutMs = LIVE_HEADERS_TIMEOUT_MS } = request;
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  // Corte de la clienta antes de las cabeceras o después: en los dos casos se cierra la conexión con la API.
  signal.addEventListener('abort', abort, { once: true });
  const stop = (): void => signal.removeEventListener('abort', abort);
  if (signal.aborted) abort();
  const timer = setTimeout(abort, timeoutMs);
  const upstream = await openUpstream(request, controller.signal).finally(() =>
    clearTimeout(timer)
  );
  if (!upstream?.ok || !upstream.body || signal.aborted) {
    abort();
    stop();
    return failure(upstream && PASSED.includes(upstream.status) ? upstream.status : 503);
  }
  return new Response(relay(upstream.body, stop), { status: 200, headers: STREAM_HEADERS });
}

import { vi } from 'vitest';
import type { DispatchBoard, DispatchItem } from '../../lib/dispatch';
import type { DeliveryStatus } from '../../lib/orders';

// Datos y una API simulada para las pruebas del tablero. `fakeApi` de `src/test` no espera respuestas lentas ni
// atiende el corte de `AbortSignal`; aquí cada ruta puede tardar, colgarse o fallar.

// 15:00 en La Paz.
export const SERVER_NOW = '2026-12-17T19:00:00.000Z';

export const ID_A = '5a3b1c52-9b7e-4d21-8c63-5a0e7d9b1f01';
export const ID_B = '5a3b1c52-9b7e-4d21-8c63-5a0e7d9b1f02';
export const ID_C = '5a3b1c52-9b7e-4d21-8c63-5a0e7d9b1f03';

export const item = (over: Partial<DispatchItem> = {}): DispatchItem => ({
  id: ID_A,
  code: 'A-0012',
  deliveryMode: 'PICKUP',
  deliveryStatus: 'PENDING',
  paidAt: '2026-12-17T12:00:00.000Z',
  preparedAt: null,
  sentAt: null,
  pickupAt: null,
  note: null,
  problem: null,
  missing: null,
  alert: null,
  contact: { name: 'Ana', phone: '+59170000001', recipientName: null, city: null },
  lines: [
    { productName: 'Sandalia Mía', size: '37', color: 'beige', sku: 'SAN-37', units: 1, photo: null, location: 'B-3' },
  ],
  ...over,
});

export const board = (items: DispatchItem[], over: Partial<DispatchBoard> = {}): DispatchBoard => ({
  serverNow: SERVER_NOW,
  items,
  truncated: false,
  deliveredToday: 0,
  ...over,
});

// Lo que responde la API a un paso: el pedido con su paso nuevo y la hora de cada uno.
export function orderBody(base: DispatchItem, status: DeliveryStatus, times: Record<string, string | null> = {}) {
  return {
    id: base.id,
    number: 12,
    code: base.code,
    status: 'PAID',
    deliveryMode: base.deliveryMode,
    deliveryStatus: status,
    preparedAt: null,
    sentAt: null,
    deliveredAt: null,
    pickupAt: base.pickupAt,
    contact: { customerPhone: '+59170000001', customerName: 'Ana', deliveryAddress: 'Calle Sucre 123' },
    lines: [],
    ...times,
  };
}

export const STEP_TIME = '2026-12-17T19:00:05.000Z';

// ---------------------------------------------------------------------------------------------------------
// API simulada

export interface Req {
  method: string;
  path: string;
  body: unknown;
}

type Reply = { status: number; body: unknown };
export type Route = (request: Req) => unknown | Promise<unknown>;

const isReply = (value: unknown): value is Reply =>
  typeof value === 'object' && value !== null && typeof (value as Reply).status === 'number';

const toResponse = (result: unknown): Response => {
  const reply: Reply = isReply(result) ? result : { status: 200, body: result };
  return new Response(JSON.stringify(reply.body ?? null), { status: reply.status });
};

// Una respuesta que nunca llega.
export const hang = (): Promise<never> => new Promise<never>(() => undefined);

// Corta con un `AbortError` cuando `signal` se cancela, como hace `fetch`.
function abortable(work: Promise<Response>, signal: AbortSignal | null | undefined): Promise<Response> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    work.then(resolve, reject);
  });
}

const toReq = (input: string, init: RequestInit): Req => ({
  method: init.method ?? 'GET',
  path: new URL(input, 'http://panel.test').pathname.replace(/^\/api\//, ''),
  body: init.body ? JSON.parse(String(init.body)) : undefined,
});

// Rutas «MÉTODO ruta» con parámetros tal cual (`POST orders/<id>/prepared`). Devuelve las llamadas recibidas.
export function stubApi(routes: Record<string, Route>): Req[] {
  const calls: Req[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init: RequestInit = {}) => {
      const request = toReq(input, init);
      calls.push(request);
      const route = routes[`${request.method} ${request.path}`];
      const answer = route ? route(request) : { status: 404, body: { message: 'Ruta no simulada' } };
      return abortable(Promise.resolve(answer).then(toResponse), init.signal);
    })
  );
  return calls;
}

export const stepPath = (id: string, route: string): string => `orders/${id}/${route}`;

export function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Un pedido de terminal listo para salir.
export const terminalItem = (id: string, code: string, over: Partial<DispatchItem> = {}): DispatchItem =>
  item({
    id,
    code,
    deliveryMode: 'TERMINAL',
    deliveryStatus: 'PREPARED',
    preparedAt: '2026-12-17T14:00:00.000Z',
    contact: { name: 'Rosa', phone: '+59170000002', recipientName: 'Rosa', city: 'Cochabamba' },
    ...over,
  });

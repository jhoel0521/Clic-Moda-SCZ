import { clearPlaces } from './return-place';

// Cliente del navegador: llama a las rutas /api/* del propio panel (que reenvían a la API con el token).
export interface FieldIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues: FieldIssue[] = [],
    readonly code: string | null = null,
    readonly details: Record<string, unknown> | null = null
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const issuesOf = (body: unknown): FieldIssue[] => {
  const issues = (body as { issues?: unknown } | null)?.issues;
  return Array.isArray(issues) ? (issues as FieldIssue[]) : [];
};

const codeOf = (body: unknown): string | null => {
  const code = (body as { error?: unknown } | null)?.error;
  return typeof code === 'string' ? code : null;
};

const detailsOf = (body: unknown): Record<string, unknown> | null => {
  const details = (body as { details?: unknown } | null)?.details;
  return typeof details === 'object' && details !== null ? (details as Record<string, unknown>) : null;
};

const messageOf = (body: unknown, fallback: string): string => {
  const message = (body as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) return message.join('. ');
  return typeof message === 'string' && message ? message : fallback;
};

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Sesión vencida: se borran las alturas guardadas de las listas (D12) y se va a la entrada, con la ruta y su consulta
// en `next` para volver al mismo filtro después de entrar.
function leaveExpiredSession(): void {
  clearPlaces();
  window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
}

// Cierra una respuesta: sesión vencida lleva al inicio de sesión y un error se convierte en ApiError.
async function settle<T>(response: Response, path: string): Promise<T> {
  const data = await readBody(response);
  if (response.status === 401 && typeof window !== 'undefined' && path !== 'login') leaveExpiredSession();
  if (!response.ok) {
    const message = messageOf(data, 'No se pudo completar la acción');
    throw new ApiError(response.status, message, issuesOf(data), codeOf(data), detailsOf(data));
  }
  return data as T;
}

// Sube un formulario con archivos (multipart): el navegador pone el tipo y el límite del cuerpo.
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return settle<T>(await fetch(`/api/${path}`, { method: 'POST', body: form }), path);
}

// Un corte hecho con `AbortController` rechaza con un `AbortError`: no es un error de la API.
// `AbortSignal.timeout()` rechaza con un `TimeoutError`; `controller.abort()`, con un `AbortError`.
export const isAborted = (failure: unknown): boolean =>
  failure instanceof DOMException && (failure.name === 'AbortError' || failure.name === 'TimeoutError');

// `signal` es opcional: con él, quien llama puede cortar la petición (el tablero corta un paso a los 10 s).
export async function api<T>(
  method: Method,
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body === undefined ? extraHeaders : { 'Content-Type': 'application/json', ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  return settle<T>(response, path);
}

import type { APIRoute } from 'astro';
import { callApi } from '../../lib/api-server';
import { CHECK_TIMEOUT_MS } from '../../lib/current-session';
import { clearSession, readSession, SESSION_COOKIE } from '../../lib/session';

// Respuesta de la API a la salida: su estado, o null si no respondió en 3 s. Sin cookie cuenta como un 401.
async function apiStatus(token: string | undefined, everywhere: boolean): Promise<number | null> {
  if (!token) return 401;
  try {
    const path = everywhere ? '/auth/logout/all' : '/auth/logout';
    return (await callApi(path, { method: 'POST', token, timeoutMs: CHECK_TIMEOUT_MS })).status;
  } catch {
    return null;
  }
}

const done = (aviso?: string): Response => Response.json(aviso ? { ok: true, aviso } : { ok: true });

// Salir de este dispositivo siempre borra la cookie y responde 200; el aviso solo sale si la API no confirmó.
function leaveThisDevice(status: number | null): Response {
  return status === 204 || status === 401 ? done() : done('salio-sin-confirmar');
}

// Salir de todos solo borra la cookie si la API respondió: 204 (salió) o 401 (ya estaba cerrada). Si no, 502.
function leaveEverywhere(status: number | null): Response | null {
  if (status === 204) return done('salio-de-todos');
  if (status === 401) return done('sesion-ya-cerrada');
  return null;
}

// Ruta pública del panel: responde también sin cookie. Recibe `{ everywhere: boolean }`; sin cuerpo, vale false.
// El 401 de «todos» responde 200 a propósito: client-api.ts manda a /login ante un 401 antes de que el diálogo decida.
export const POST: APIRoute = async ({ request, cookies }) => {
  const body = (await request.json().catch(() => null)) as { everywhere?: unknown } | null;
  const everywhere = body?.everywhere === true;
  const status = await apiStatus(readSession(cookies.get(SESSION_COOKIE)?.value)?.token, everywhere);
  const response = everywhere ? leaveEverywhere(status) : leaveThisDevice(status);
  if (!response)
    return Response.json({ message: 'No pudimos cerrar tus sesiones. Intenta de nuevo.' }, { status: 502 });
  clearSession(cookies);
  return response;
};

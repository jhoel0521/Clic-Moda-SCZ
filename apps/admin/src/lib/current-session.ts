import { callApi } from './api-server';
import { readSession, type RoleName, type Session } from './session';

export const CHECK_TIMEOUT_MS = 3000;
// La cookie se reescribe como mucho una vez al día (o si cambian el nombre, el correo o los roles).
export const REWRITE_AFTER_MS = 24 * 60 * 60 * 1000;

// activa: la API confirmó la sesión (`rewrite` dice si hay que reescribir la cookie con los datos nuevos).
// cerrada: no hay cookie o la API dijo 401. sin comprobar: la API no respondió; se usa la copia de la cookie.
export type CurrentSession =
  | { state: 'activa'; session: Session; rewrite: boolean }
  | { state: 'cerrada' }
  | { state: 'sin comprobar'; session: Session };

interface MeBody {
  id: string;
  email: string;
  name: string;
  roles: RoleName[];
}

const isMe = (body: unknown): body is MeBody => {
  const me = body as MeBody | null;
  return typeof me?.id === 'string' && typeof me.email === 'string' && Array.isArray(me.roles);
};

const sameUser = (a: Session['user'], b: Session['user']): boolean =>
  a.name === b.name && a.email === b.email && a.roles.join() === b.roles.join();

function confirmed(stored: Session, me: MeBody, now: number): CurrentSession {
  const user = { id: me.id, email: me.email, name: me.name, roles: me.roles };
  const rewrite = now - stored.renewedAt >= REWRITE_AFTER_MS || !sameUser(stored.user, user);
  const renewedAt = rewrite ? now : stored.renewedAt;
  return { state: 'activa', session: { token: stored.token, user, renewedAt }, rewrite };
}

// Comprueba la sesión de la cookie con la API (GET /auth/me, máximo 3 s).
export async function currentSession(raw: string | undefined, now: number = Date.now()): Promise<CurrentSession> {
  const stored = readSession(raw);
  if (!stored) return { state: 'cerrada' };
  try {
    const result = await callApi('/auth/me', { token: stored.token, timeoutMs: CHECK_TIMEOUT_MS });
    if (result.status === 401) return { state: 'cerrada' };
    if (result.status === 200 && isMe(result.body)) return confirmed(stored, result.body, now);
  } catch {
    // Sin respuesta: no se saca a nadie por una falla de la API.
  }
  return { state: 'sin comprobar', session: stored };
}

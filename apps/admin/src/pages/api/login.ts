import type { APIRoute } from 'astro';
import { callApi } from '../../lib/api-server';
import { saveSession, type SessionUser } from '../../lib/session';

interface LoginBody {
  accessToken: string;
  expiresInSeconds: number;
  user: SessionUser;
}

// Inicia sesión contra la API y guarda el token en una cookie httpOnly (nunca llega al JavaScript).
// `expiresInSeconds` es el plazo sin uso de la sesión: la cookie no lo usa, porque la API decide cuándo vence.
export const POST: APIRoute = async ({ request, cookies }) => {
  const credentials = await request.json().catch(() => null);
  const result = await callApi('/auth/login', { method: 'POST', body: credentials });
  if (result.status !== 200) {
    return Response.json(result.body ?? { message: 'No se pudo iniciar sesión' }, {
      status: result.status,
    });
  }
  const login = result.body as LoginBody;
  saveSession(cookies, { token: login.accessToken, user: login.user, renewedAt: Date.now() });
  return Response.json({ user: login.user });
};

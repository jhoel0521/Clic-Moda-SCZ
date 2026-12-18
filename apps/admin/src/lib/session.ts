import type { AstroCookies } from 'astro';

// Sesión del panel: se guarda en una cookie httpOnly, así el JavaScript del navegador nunca ve el token.
// La cookie no decide cuándo vence la sesión: lo decide la API. Por eso dura lo máximo que aceptan los navegadores.
export const SESSION_COOKIE = 'clic_admin_session';
export const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export type RoleName = 'GERENTE' | 'DESPACHO' | 'ATENCION';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  roles: RoleName[];
}

export interface Session {
  token: string;
  user: SessionUser;
  renewedAt: number; // hora en que se escribió la cookie, en milisegundos desde 1970
}

export const encodeSession = (session: Session): string => encodeURIComponent(JSON.stringify(session));

const isSession = (value: unknown): value is Session => {
  const session = value as Session;
  return typeof session?.token === 'string' && Array.isArray(session.user?.roles);
};

// Lee la cookie; devuelve null si falta o está mal formada. No mira fechas: la API dice si la sesión vale.
// Una cookie sin `renewedAt` (formato anterior) cuenta como escrita en 0.
export function readSession(raw: string | undefined): Session | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (!isSession(parsed)) return null;
    const renewedAt = typeof parsed.renewedAt === 'number' ? parsed.renewedAt : 0;
    return { token: parsed.token, user: parsed.user, renewedAt };
  } catch {
    return null;
  }
}

// Escribe la cookie de sesión. Secure en producción; ADMIN_INSECURE_COOKIES=1 solo para probar el build por HTTP en local.
export function saveSession(cookies: Pick<AstroCookies, 'set'>, session: Session): void {
  cookies.set(SESSION_COOKIE, encodeSession(session), {
    httpOnly: true,
    sameSite: 'lax',
    secure: import.meta.env.PROD && process.env.ADMIN_INSECURE_COOKIES !== '1',
    path: '/',
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearSession(cookies: Pick<AstroCookies, 'delete'>): void {
  cookies.delete(SESSION_COOKIE, { path: '/' });
}

// Qué puede hacer cada rol: el Gerente todo; Despacho opera el almacén; Atención opera pedidos.
export type Permission =
  | 'catalog:write'
  | 'stock:write'
  | 'orders:write'
  | 'accounts:manage'
  | 'accounts:delete'
  | 'chats:simulate'
  | 'chats:work'
  | 'agent:switch'
  | 'texts:edit';

const GRANTS: Record<Permission, RoleName[]> = {
  'catalog:write': ['GERENTE'],
  'stock:write': ['GERENTE', 'DESPACHO'],
  'orders:write': ['GERENTE', 'ATENCION'],
  'accounts:manage': ['GERENTE', 'ATENCION'],
  'accounts:delete': ['GERENTE'],
  'chats:simulate': ['GERENTE'],
  'chats:work': ['GERENTE', 'ATENCION'],
  'agent:switch': ['GERENTE', 'ATENCION'],
  'texts:edit': ['GERENTE'],
};

export const can = (session: Session | null, permission: Permission): boolean =>
  !!session && session.user.roles.some((role) => GRANTS[permission].includes(role));

// Solo rutas internas: evita que "next" lleve a un sitio externo tras iniciar sesión.
export const safeNext = (next: string | null | undefined): string =>
  next && next.startsWith('/') && !next.startsWith('//') ? next : '/';

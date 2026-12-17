import type { AuthenticationModuleOptions } from '@nestjs/authentication';
import type { ClockPort } from '../../../shared/application/clock.port.js';

const MAX_USER_AGENT = 200;
const GOOGLE_ISSUER = 'https://accounts.google.com';

// Días sin uso tras los cuales la sesión de la clienta vence (D11). Lo comparten las opciones y el
// almacén, que borra por este mismo plazo las sesiones que ya no sirven.
export const CUSTOMER_SESSION_IDLE_DAYS = 365;
// El paquete siempre pide un tope fijo: 100 años es casi lo máximo que acepta y nunca llega a contar.
const CUSTOMER_SESSION_ABSOLUTE_DAYS = 36_500;

// El nombre de la cookie de la sesión de clienta (D7).
export const CUSTOMER_COOKIE_NAME = 'clic_customer_sid';

// Lo que sale de la configuración y las opciones necesitan (D7, D15). Un valor vacío cuenta como
// ausente; las dos credenciales de Google vienen juntas o ninguna (lo exige el esquema del entorno).
export interface CustomerAuthSettings {
  readonly shopPublicUrl: string;
  readonly googleClientId?: string;
  readonly googleClientSecret?: string;
  readonly googleIssuer?: string;
}

// Los proveedores como función: `google` solo existe con las dos credenciales, y cualquier otro
// nombre o Google apagado da `undefined` (el paquete responde 404).
function providersOf(settings: CustomerAuthSettings) {
  const { googleClientId, googleClientSecret } = settings;
  return (name: string) => {
    if (name !== 'google' || !googleClientId || !googleClientSecret) return undefined;
    return {
      issuer: settings.googleIssuer || GOOGLE_ISSUER,
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      scopes: ['openid', 'email', 'profile'],
    };
  };
}

// La sesión sigue abierta mientras se use y vence a los 365 días sin uso; el tope fijo es de 100 años
// (D11). La hora de uso se guarda a lo más una vez por hora. Las cookies van sin `Secure` y sin
// prefijo: la API solo la llama la tienda por la red interna y copia cada una a una propia.
function sessionOf(now: () => number): NonNullable<AuthenticationModuleOptions['session']> {
  return {
    cookieName: CUSTOMER_COOKIE_NAME,
    absoluteTtl: `${CUSTOMER_SESSION_ABSOLUTE_DAYS}d`,
    idleTtl: `${CUSTOMER_SESSION_IDLE_DAYS}d`,
    touchInterval: '1h',
    cookie: { secure: false, sameSite: 'lax', path: '/' },
    metadata: (request) => ({
      userAgent: String(request.headers['user-agent'] ?? '').slice(0, MAX_USER_AGENT),
    }),
    now,
  };
}

// Sesión y Google de la clienta (D7).
export function buildCustomerAuthenticationOptions(
  settings: CustomerAuthSettings,
  clock: ClockPort
): Pick<AuthenticationModuleOptions, 'session' | 'oidc'> {
  const now = (): number => clock.now().getTime();
  const base = settings.shopPublicUrl.replace(/\/+$/, '');
  return {
    session: sessionOf(now),
    oidc: {
      callbackUrl: `${base}/cuenta/:provider/regreso`,
      providers: providersOf(settings),
      transactionTtl: '10m',
      now,
      cookie: { secure: false },
    },
  };
}

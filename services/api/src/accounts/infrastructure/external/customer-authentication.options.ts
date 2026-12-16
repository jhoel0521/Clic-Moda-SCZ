import type { AuthenticationModuleOptions } from '@nestjs/authentication';
import type { ClockPort } from '../../../shared/application/clock.port.js';

const MAX_USER_AGENT = 200;
const GOOGLE_ISSUER = 'https://accounts.google.com';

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

// La sesión dura 30 días fijos desde que se abre, se use o no. Las cookies van sin `Secure` y sin
// prefijo: la API solo la llama la tienda por la red interna y copia cada una a una propia.
function sessionOf(now: () => number): NonNullable<AuthenticationModuleOptions['session']> {
  return {
    cookieName: CUSTOMER_COOKIE_NAME,
    absoluteTtl: '30d',
    idleTtl: '30d',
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

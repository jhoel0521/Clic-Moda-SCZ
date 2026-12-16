// Cookies de la sesión de clienta: la API las pone con sus nombres y la tienda las guarda con los suyos.
export const SHOP_COOKIE_OF = {
  clic_customer_sid: 'cuenta',
  oidc_tx: 'cuenta_google',
} as const;

export const ACCOUNT_COOKIE = 'cuenta';
export const GOOGLE_COOKIE = 'cuenta_google';
export const RETURN_COOKIE = 'cuenta_volver';

export interface ShopCookieOptions {
  httpOnly: true;
  sameSite: 'lax';
  path: '/';
  secure: boolean;
  /** Segundos de vida; 0 borra la cookie. Ausente = cookie de sesión. */
  maxAge?: number;
}

export interface ShopCookie {
  name: string;
  value: string;
  options: ShopCookieOptions;
}

export const shopOptions = (secure: boolean, maxAge?: number): ShopCookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  secure,
  ...(maxAge === undefined ? {} : { maxAge }),
});

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function maxAgeOf(attributes: string[]): number | undefined {
  for (const attribute of attributes) {
    const [key = '', value = ''] = attribute.split('=');
    const seconds = Number(value.trim());
    if (key.trim().toLowerCase() === 'max-age' && Number.isInteger(seconds) && seconds >= 0) {
      return seconds;
    }
  }
  return undefined;
}

function parseOne(raw: string, secure: boolean): ShopCookie | null {
  const [pair = '', ...attributes] = raw.split(';');
  const cut = pair.indexOf('=');
  const name = pair.slice(0, cut).trim() as keyof typeof SHOP_COOKIE_OF;
  const shopName = cut > 0 ? SHOP_COOKIE_OF[name] : undefined;
  if (!shopName) return null;
  const value = decoded(pair.slice(cut + 1).trim());
  return { name: shopName, value, options: shopOptions(secure, maxAgeOf(attributes)) };
}

// Convierte los `Set-Cookie` de la API en cookies de la tienda con la misma duración. Ignora las desconocidas.
export function shopCookiesFrom(
  setCookies: readonly string[],
  { secure }: { secure: boolean }
): ShopCookie[] {
  return setCookies.flatMap((raw) => parseOne(raw, secure) ?? []);
}

// Cabecera `cookie` hacia la API con las cookies de la clienta que existan.
export function apiCookieHeader(cookies: {
  session?: string | null;
  oidc?: string | null;
}): string {
  const pairs: string[] = [];
  if (cookies.session) pairs.push(`clic_customer_sid=${encodeURIComponent(cookies.session)}`);
  if (cookies.oidc) pairs.push(`oidc_tx=${encodeURIComponent(cookies.oidc)}`);
  return pairs.join('; ');
}

interface Jar {
  set(name: string, value: string, options: object): void;
  delete(name: string, options: object): void;
}

// Guarda cada cookie en la tienda; las de duración 0 se borran.
export function applyShopCookies(jar: Jar, cookies: readonly ShopCookie[]): void {
  for (const { name, value, options } of cookies) {
    if (options.maxAge === 0) jar.delete(name, { path: options.path });
    else jar.set(name, value, options);
  }
}

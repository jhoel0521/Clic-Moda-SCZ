import { App } from 'astro/app';

// El contenedor no pone `Set-Cookie` en la respuesta: las cookies viajan en un objeto aparte que esto lee.
export const setCookies = (response: Response): string[] => [
  ...App.getSetCookieFromResponse(response),
];

export interface SetCookie {
  value: string;
  flags: string[];
}

export function cookieNamed(list: readonly string[], name: string): SetCookie | undefined {
  const raw = list.find((cookie) => cookie.startsWith(`${name}=`));
  if (!raw) return undefined;
  const [pair = '', ...flags] = raw.split(';').map((part) => part.trim());
  return { value: decodeURIComponent(pair.slice(name.length + 1)), flags };
}

// Cabecera `cookie` de una petición con estas cookies.
export const cookieHeader = (cookies: Record<string, string>): string =>
  Object.entries(cookies)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join('; ');

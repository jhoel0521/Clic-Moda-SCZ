// Dominios que la tienda reconoce como propios detrás del proxy (security.allowedDomains de Astro).
// Se arma al construir desde SITE_URL; sin él queda vacío y nunca se agrega localhost.
export interface AllowedDomain {
  protocol: 'https';
  hostname: string;
}

export function allowedDomainsFrom(siteUrl: string | undefined): AllowedDomain[] {
  if (!siteUrl?.trim()) return [];
  try {
    return [{ protocol: 'https', hostname: new URL(siteUrl).hostname }];
  } catch {
    throw new Error('SITE_URL no es una URL válida');
  }
}

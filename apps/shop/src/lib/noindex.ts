// Demo pública: con SITE_NOINDEX=1 toda respuesta lleva `X-Robots-Tag: noindex, nofollow`. Se lee al
// responder (no al construir), así la misma imagen sirve para producción y para la demo.
// No se bloquea en robots.txt: si el buscador no puede entrar, tampoco ve el noindex.
export const NOINDEX_VALUE = 'noindex, nofollow';

export const noindexEnabled = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.SITE_NOINDEX === '1';

// Agrega la cabecera. Una respuesta con cabeceras inmutables (p. ej. una redirección) se copia.
export function withNoindex(response: Response): Response {
  try {
    response.headers.set('X-Robots-Tag', NOINDEX_VALUE);
    return response;
  } catch {
    const copy = new Response(response.body, response);
    copy.headers.set('X-Robots-Tag', NOINDEX_VALUE);
    return copy;
  }
}

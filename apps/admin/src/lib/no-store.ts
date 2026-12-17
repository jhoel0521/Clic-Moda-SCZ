// Las pantallas del panel no se guardan: después de salir, «Atrás» no puede mostrar pedidos ni teléfonos.
export const NO_STORE_VALUE = 'private, no-store';

// Agrega `Cache-Control` si la respuesta no trae uno (los adjuntos y las fotos ya traen el suyo).
// Una respuesta con cabeceras inmutables (p. ej. una redirección) se copia.
export function withNoStore(response: Response): Response {
  if (response.headers.has('Cache-Control')) return response;
  try {
    response.headers.set('Cache-Control', NO_STORE_VALUE);
    return response;
  } catch {
    const copy = new Response(response.body, response);
    copy.headers.set('Cache-Control', NO_STORE_VALUE);
    return copy;
  }
}

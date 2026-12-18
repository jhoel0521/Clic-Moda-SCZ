// El enlace de antes: `/pedidos?pedido=<id>` (D11). Lo lee el servidor y manda a la página del pedido.

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const NOT_FOUND_PATH = '/pedidos/no-encontrado';

// Nulo si la dirección no trae `pedido`. Con un uuid, `/pedidos/<id>`; con cualquier otro valor, la página de
// «No encontramos este pedido». El valor recibido nunca va en la redirección: con `../` llevaría a otra pantalla.
export function orderRedirect(search: string): string | null {
  const value = new URLSearchParams(search).get('pedido');
  if (value === null) return null;
  return ORDER_ID.test(value) ? `/pedidos/${value}` : NOT_FOUND_PATH;
}

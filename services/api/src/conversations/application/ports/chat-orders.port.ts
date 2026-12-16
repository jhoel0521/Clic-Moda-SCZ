// Lo que el chat pide a los pedidos de la clienta: alargar o soltar el plazo de sus pedidos apartados
// (`RESERVED`), buscados por su teléfono. Cada llamada devuelve cuántas reservas cambió. Es la única puerta
// de `conversations` hacia `orders` (D3).
export interface ChatOrdersPort {
  // Una persona tomó el caso: alarga las reservas `ACTIVE`, con el tope contado desde la primera toma.
  hold(phone: string): Promise<number>;
  // El caso se devolvió o se cerró: las reservas que se alargaron vuelven al plazo normal.
  release(phone: string): Promise<number>;
  // Llegó un adjunto: suma una prórroga corta, una sola vez por reserva.
  extendForAttachment(phone: string): Promise<number>;
}

export const CHAT_ORDERS = Symbol('ChatOrdersPort');

import type { PublicOrderResult } from './public-order.dtos.js';

// Lo que la ruta de la cuenta pide al historial. `page` llega como texto (`?page=`): el caso de uso lo
// valida y un valor inválido responde 422 en `page`. Nulo es la página 1.
export interface ListAccountOrdersQuery {
  readonly accountId: string;
  readonly page: string | null;
}

// Una página del historial: los pedidos con la vista pública, el total de la cuenta y la página pedida.
export interface AccountOrdersPageResult {
  readonly items: readonly PublicOrderResult[];
  readonly total: number;
  readonly page: number;
}

// «Reclamar» un pedido: enlazarlo a la cuenta con sesión (D11).
export interface ClaimOrderCommand {
  readonly accountId: string;
  readonly orderId: string;
}

export interface ClaimOrderResult {
  readonly orderId: string;
}

// Consulta de «¿se puede agregar este pedido a mi cuenta?» (D11).
export interface GetOrderAccountLinkQuery {
  readonly accountId: string;
  readonly orderId: string;
}

// `MINE`: ya es de la cuenta; `AVAILABLE`: es `WEB` y no tiene cuenta; `NONE`: cualquier otro caso, sin decir de
// quién es (D11).
export interface OrderAccountLinkResult {
  readonly link: 'MINE' | 'AVAILABLE' | 'NONE';
}

// «Enlazar por número»: los pedidos `WEB` sin cuenta de un teléfono, tras validarlo en una cuenta (D5).
export interface LinkWebOrdersByPhoneCommand {
  readonly accountId: string;
  readonly phone: string;
}

import type { HoldLine } from '../../domain/tool-arguments.js';
import type { CartView, OrderView } from '../../domain/tool-results.js';

export interface HoldRequest {
  // El teléfono y el nombre de la conversación: los pone el servidor, nunca el modelo.
  readonly phone: string;
  readonly name: string | null;
  readonly cartCode: string | null;
  readonly lines: readonly HoldLine[] | null;
  // `agent:<mensaje>:<paso>`: una corrida repetida no crea un segundo pedido.
  readonly key: string;
}

export type HoldFailure = 'PAIR_LIMIT' | 'NO_STOCK' | 'CART_INVALID';

export type HoldOutcome =
  | { readonly held: true; readonly order: OrderView }
  // El pedido existe pero el par todavía no está apartado (`RESERVING`): no se puede decir «te aparté».
  | { readonly held: false; readonly reason: 'PENDING'; readonly order: OrderView }
  | { readonly held: false; readonly reason: HoldFailure };

// Lo que el agente lee y hace con los pedidos (D5). Un pedido de otro teléfono se ve como uno que no existe.
export interface OrderLookup {
  find(code: string, phone: string): Promise<OrderView | null>;
  // Hasta 5 pedidos abiertos o pagados de ese teléfono, el más nuevo primero.
  list(phone: string): Promise<OrderView[]>;
  // El carrito con precio y disponibilidad de hoy; nulo si no existe, venció o ya se usó.
  cart(code: string): Promise<CartView | null>;
  hold(request: HoldRequest): Promise<HoldOutcome>;
}

export const ORDER_LOOKUP = Symbol('OrderLookup');

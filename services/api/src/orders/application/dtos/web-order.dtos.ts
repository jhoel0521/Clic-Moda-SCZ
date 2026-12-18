import type { PublicOrderView } from './public-order.dtos.js';

// Comando de «crear pedido web» (D3). Los textos llegan tal como los mandó la tienda: el caso de uso
// limpia el nombre y el de pedido valida el resto.
export interface PlaceWebOrderCommand {
  readonly customer: { readonly phone: string; readonly name: string | null };
  readonly lines: readonly { readonly sku: string; readonly units: number }[];
  readonly deliveryMode: string;
  readonly ref: string | null;
  readonly idempotencyKey: string | null;
  // La cuenta con sesión que hace el pedido (D11); sin sesión, nulo o ausente.
  readonly accountId?: string | null;
}

// El pedido web ya como lo ve la clienta, y si fue una repetición de la clave (D3, D5). Un pedido recién
// creado no tiene devoluciones: `refunds` va vacía (order-refunds D4).
export interface PlaceWebOrderResult {
  readonly order: PublicOrderView;
  readonly replayed: boolean;
}

// Las reglas de compra que la tienda necesita y solo la API conoce (D6).
export interface CheckoutRulesResult {
  readonly maxPairs: number;
  readonly maxLines: number;
  readonly holdSeconds: number;
}

import type { PlaceOrderLine } from './order.dtos.js';

// Comando de «emitir carrito» (D9). Solo variante y unidades: cualquier precio que llegue se ignora.
export interface IssueCartCommand {
  readonly lines: readonly PlaceOrderLine[];
  readonly ref: string | null;
}

export interface IssueCartResult {
  readonly code: string;
  readonly expiresAt: Date;
}

// Una línea de un carrito leído, recalculada en cada lectura con el precio y el disponible de hoy.
export interface CartLineView {
  readonly variantId: string;
  readonly productName: string;
  readonly size: string;
  readonly color: string | null;
  readonly sku: string;
  readonly units: number;
  readonly priceCents: number;
  readonly subtotalCents: number;
  readonly available: number;
  // El disponible alcanza para las unidades pedidas.
  readonly enough: boolean;
}

// Lo que devuelve leer un código (D9 «GET /carts/:code»). Leer no lo consume.
export type CartReadResult =
  | { readonly status: 'NOT_FOUND' }
  | { readonly status: 'EXPIRED' }
  | { readonly status: 'CONSUMED'; readonly orderId: string }
  | {
      readonly status: 'VALID';
      readonly code: string;
      readonly ref: string | null;
      readonly expiresAt: Date;
      readonly lines: readonly CartLineView[];
      readonly totalCents: number;
    };

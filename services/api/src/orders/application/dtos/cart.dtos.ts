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

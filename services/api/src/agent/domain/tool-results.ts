// La forma de lo que devuelven las herramientas (D5): lo comparten las herramientas, que lo escriben, y el
// libro de hechos del validador, que lo lee. Nunca lleva existencias, teléfonos, nombres ni el id del pedido.

export type AvailabilityState = 'in_stock' | 'low' | 'out';

export interface ModelSummary {
  readonly slug: string;
  readonly name: string;
  readonly priceFrom: string;
  readonly availability: AvailabilityState;
}

export interface VariantView {
  readonly sku: string;
  readonly size: string;
  readonly color: string | null;
  readonly price: string;
  readonly availability: AvailabilityState;
}

export interface OrderLineView {
  readonly productName: string;
  readonly size: string | null;
  readonly color: string | null;
  readonly sku: string;
  readonly units: number;
  readonly priceCents: number;
}

export interface OrderView {
  readonly code: string;
  readonly status: string;
  readonly expiresAt: string | null;
  readonly totalCents: number;
  readonly lines: readonly OrderLineView[];
}

export interface CartLineView extends OrderLineView {
  readonly availability: AvailabilityState;
}

export interface CartView {
  readonly code: string;
  readonly totalCents: number;
  readonly lines: readonly CartLineView[];
}

export interface ToolResult {
  readonly name: string;
  readonly result: unknown;
}

import type {
  LineStatus,
  OrderStatus,
  DeliveryMode,
  DeliveryStatus,
} from '../../domain/value-objects/order-values.js';

// La foto de una línea con las URL de la tienda (D5).
export interface PublicPhoto {
  readonly alt: string;
  readonly thumb: string;
  readonly card: string;
}

// Una línea de la vista pública: solo estas claves, copiadas una por una (D5).
export interface PublicOrderLineResult {
  readonly lineNo: number;
  readonly productName: string;
  readonly slug: string | null;
  readonly size: string | null;
  readonly color: string | null;
  readonly sku: string;
  readonly units: number;
  readonly priceCents: number;
  readonly status: LineStatus;
  readonly photo: PublicPhoto | null;
}

// La vista pública de un pedido web: sin teléfono, nombres, `customerId`, `number`, `ref`, creador, datos
// del pago ni motivos (D5).
export interface PublicOrderResult {
  readonly id: string;
  readonly code: string;
  // El enlace corto e inadivinable del pedido (D8): solo esta vista y la lista de la cuenta lo llevan.
  readonly linkCode: string;
  readonly status: OrderStatus;
  readonly deliveryMode: DeliveryMode;
  // El paso de entrega, sin horas, personas ni dirección.
  readonly deliveryStatus: DeliveryStatus;
  readonly totalCents: number;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
  readonly lines: readonly PublicOrderLineResult[];
}

// Una devolución en la vista pública (order-refunds D4): solo su estado y, si ya se devolvió, cuánto y
// cuándo. Sin motivo, medio, notas ni personas; las `VOID` no salen.
export interface PublicRefundResult {
  readonly status: 'DUE' | 'DONE';
  // Lo devuelto (`returnedCents`); null mientras esté por devolver.
  readonly cents: number | null;
  // La hora del registro (`doneAt`); null mientras esté por devolver.
  readonly at: Date | null;
}

// La vista pública de un pedido con sus devoluciones (order-refunds D4): la lee la página del pedido y la
// devuelve `POST /public/orders`, con `refunds` vacía. «Mis pedidos» y la consulta del agente siguen con
// `PublicOrderResult`, sin devoluciones.
export type PublicOrderView = PublicOrderResult & {
  readonly refunds: readonly PublicRefundResult[];
};

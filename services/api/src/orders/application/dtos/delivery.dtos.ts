import type { OrderDispatchData, OrderResult } from './order.dtos.js';

// El paso de entrega que marca una persona del personal hacia adelante.
export type DeliveryStep = 'PREPARED' | 'SENT' | 'DELIVERED';

// Comando de «preparado», «salió» o «entregado» (D3). `by` es el id de la persona de la sesión. Con
// `onlyPaid` (Despacho), un pedido que no está `PAID` no existe.
export interface AdvanceDeliveryCommand {
  readonly orderId: string;
  readonly step: DeliveryStep;
  readonly by: string;
  readonly onlyPaid: boolean;
}

// Comando de «volver un paso» (D5). `from` y `at` llegan tal como los mandó quien llama: el caso de uso
// los valida y uno inválido o ausente responde 422 en su campo.
export interface StepBackCommand {
  readonly orderId: string;
  readonly from?: string | null;
  readonly at?: string | null;
  readonly by: string;
  readonly onlyPaid: boolean;
}

// Comando de «cambiar la entrega» (D5). Los textos llegan tal como los mandó quien llama: el caso de uso
// los valida y un valor inválido responde 422 con su campo. Un campo ausente (`undefined`) no se toca;
// `null` lo borra.
export interface SetDeliveryCommand {
  readonly orderId: string;
  readonly by: string;
  readonly deliveryMode?: string | null;
  readonly address?: string | null;
  readonly city?: string | null;
  readonly recipientName?: string | null;
  readonly recipientPhone?: string | null;
  readonly pickupAt?: string | null;
  readonly onlyPaid: boolean;
}

// La nota del almacén o el seguimiento: el texto llega tal como lo mandó quien llama; vacío o null lo borra.
export interface SetOrderTextCommand {
  readonly orderId: string;
  readonly field: 'note' | 'tracking';
  readonly text: string | null;
  readonly onlyPaid: boolean;
}

// Abrir un problema (`kind` y `note`, tal como los mandó quien llama) o cerrar el abierto (D5). El tipo y
// la nota los valida el caso de uso: uno inválido o ausente responde 422 en su campo.
export type OrderProblemCommand = {
  readonly orderId: string;
  readonly by: string;
  readonly onlyPaid: boolean;
} & (
  | { readonly action: 'REPORT'; readonly kind?: string | null; readonly note?: string | null }
  | { readonly action: 'SOLVE' }
);

// Cerrar con devolución (D5). Solo Atención y Gerente: no hay `onlyPaid`.
export interface ReturnOrderCommand {
  readonly orderId: string;
  readonly reason?: string | null;
  readonly note?: string | null;
  readonly restockLines?: readonly number[] | null;
  readonly by: string;
}

// Lo que responden las acciones: el pedido como lo lee `GET /orders/:id` y lo que quedó guardado para el
// personal en ESTE mismo cambio. Va aparte porque `OrderResult` nunca lo lleva (D5).
export interface DeliveryResult {
  readonly order: OrderResult;
  readonly dispatch: OrderDispatchData;
}

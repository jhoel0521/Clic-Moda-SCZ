import type { OrderResult } from './order.dtos.js';

// El paso de entrega que marca una persona del personal.
export type DeliveryStep = 'PREPARED' | 'DELIVERED';

// Comando de «preparado» o «entregado» (D3). `by` es el id de la persona de la sesión. Con `onlyPaid`
// (Despacho), un pedido que no está `PAID` no existe.
export interface AdvanceDeliveryCommand {
  readonly orderId: string;
  readonly step: DeliveryStep;
  readonly by: string;
  readonly onlyPaid: boolean;
}

// Comando de «cambiar la entrega» (D3). Los textos llegan tal como los mandó quien llama: el caso de
// uso los valida y un valor inválido responde 422 con su campo.
export interface SetDeliveryCommand {
  readonly orderId: string;
  readonly deliveryMode: string | null;
  readonly address: string | null;
  readonly onlyPaid: boolean;
}

// Lo que responden los dos: el pedido como lo lee `GET /orders/:id` y la dirección de entrega que quedó
// guardada en ESTE mismo cambio. La dirección va aparte porque `OrderResult` nunca la lleva (es un dato
// personal que solo va en el contacto) y así la respuesta no mezcla la modalidad de un cambio con la
// dirección de otro hecho a la vez por otra persona.
export interface DeliveryResult {
  readonly order: OrderResult;
  readonly deliveryAddress: string | null;
}

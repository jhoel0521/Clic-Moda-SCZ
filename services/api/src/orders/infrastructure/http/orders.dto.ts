import { z } from 'zod';
import type {
  OrderContact,
  OrderResult,
  PlaceOrderCommand,
  PlaceOrderResult,
} from '../../application/dtos/order.dtos.js';

// Solo la forma (D11 «400 o 422»): tipos y listas. Toda regla de negocio (E.164, largos, máximos,
// `deliveryMode`, exclusividad de `cartCode` y `lines`, `ref`) la valida el caso de uso con 422.
export const createOrderSchema = z.object({
  customer: z.object({ phone: z.string(), name: z.string().nullish() }),
  cartCode: z.string().nullish(),
  lines: z.array(z.object({ variantId: z.string(), units: z.number().int() })).nullish(),
  deliveryMode: z.string(),
  ref: z.string().nullish(),
  recipientName: z.string().nullish(),
});
export type CreateOrderDto = z.infer<typeof createOrderSchema>;

// Arma el comando de un pedido del personal (D7 «HTTP»): origen `STAFF` y `createdBy` la persona.
export function toPlaceOrderCommand(
  body: CreateOrderDto,
  idempotencyKey: string | undefined,
  createdBy: string
): PlaceOrderCommand {
  const { customer, deliveryMode } = body;
  return {
    ...{ source: 'STAFF', customer: { phone: customer.phone, name: customer.name ?? null } },
    ...{ cartCode: body.cartCode ?? null, deliveryMode, createdBy },
    ...{ ref: body.ref ?? null, recipientName: body.recipientName ?? null },
    lines: body.lines?.map(({ variantId, units }) => ({ variantId, units })) ?? null,
    idempotencyKey: idempotencyKey ?? null,
  };
}

// El pedido de las rutas del personal: el resultado del caso de uso más el contacto bajo `contact`.
export type OrderResponseDto = OrderResult & { readonly contact: OrderContact };

export const toOrderResponse = (order: OrderResult, contact: OrderContact): OrderResponseDto => ({
  ...order,
  contact,
});

const IN_TRANSIT = new Set(['RESERVING', 'CONFIRMING']);

// 201 al crear con el pedido estable, 200 al repetir una clave con el pedido estable; 202 si sigue en
// tránsito (D7).
export function createStatusCode(result: PlaceOrderResult): 200 | 201 | 202 {
  if (IN_TRANSIT.has(result.order.status)) return 202;
  return result.replayed ? 200 : 201;
}

// Confirmar: 200 con el pedido estable (también `EXPIRED`); 202 si la espera se agotó con el pedido
// `RESERVING` o `CONFIRMING` (D7).
export const confirmStatusCode = (order: OrderResult): 200 | 202 =>
  IN_TRANSIT.has(order.status) ? 202 : 200;

import { z } from 'zod';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import type {
  DescribedLine,
  OrderContact,
  OrderLineResult,
  OrderResult,
  PlaceOrderCommand,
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

// Confirmar: cuerpo opcional con el estado que la persona vio; su valor lo valida el caso de uso (422).
export const confirmPaymentSchema = z.object({ expectedStatus: z.string().nullish() }).optional();
export type ConfirmPaymentDto = z.infer<typeof confirmPaymentSchema>;

// La lista del personal: solo la forma (textos opcionales); grupo, página y búsqueda los valida el
// caso de uso con 422 en su campo (D10).
export const listOrdersQuerySchema = z.object({
  group: z.string().optional(),
  q: z.string().optional(),
  delivery: z.string().optional(),
  page: z.string().optional(),
});
export type ListOrdersQueryDto = z.infer<typeof listOrdersQuerySchema>;

// Cambiar la entrega: solo la forma (D4). La modalidad y la dirección las valida el caso de uso con 422.
export const setDeliverySchema = z.object({
  deliveryMode: z.string().nullish(),
  address: z.string().nullish(),
});
export type SetDeliveryDto = z.infer<typeof setDeliverySchema>;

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

// El pedido de las rutas del personal: el resultado del caso de uso con el contacto bajo `contact` y
// cada línea con su descripción (D11).
export type OrderResponseDto = Omit<OrderResult, 'lines' | 'linkCode'> & {
  readonly contact: OrderContact;
  readonly lines: readonly (OrderLineResult & DescribedLine)[];
};

export const toOrderResponse = (
  order: OrderResult,
  contact: OrderContact,
  descriptions: ReadonlyMap<string, DescribedLine>
): OrderResponseDto => {
  // El código de enlace no sale en las respuestas del personal (D8).
  const { linkCode: _linkCode, ...rest } = order;
  return {
    ...rest,
    contact,
    lines: order.lines.map((line) => ({
      ...line,
      ...(descriptions.get(line.variantId) as DescribedLine),
    })),
  };
};

const IN_TRANSIT = new Set(['RESERVING', 'CONFIRMING']);

// 201 al crear con el pedido estable, 200 al repetir una clave con el pedido estable; 202 si sigue en
// tránsito (D7).
export function createStatusCode(result: {
  readonly order: { readonly status: OrderStatus };
  readonly replayed: boolean;
}): 200 | 201 | 202 {
  if (IN_TRANSIT.has(result.order.status)) return 202;
  return result.replayed ? 200 : 201;
}

// Confirmar: 200 con el pedido estable (también `EXPIRED`); 202 si la espera se agotó con el pedido
// `RESERVING` o `CONFIRMING` (D7).
export const confirmStatusCode = (order: OrderResult): 200 | 202 =>
  IN_TRANSIT.has(order.status) ? 202 : 200;

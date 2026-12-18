import { z } from 'zod';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import type {
  OrderResult,
  PlaceOrderCommand,
  StaffOrderView,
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

// Cambiar la entrega: solo la forma (D5). Cada dato es texto, null o ausente: el controlador lo pasa tal
// cual, porque ausente no toca el dato y null lo borra. Las reglas las valida el caso de uso con 422.
export const setDeliverySchema = z.object({
  deliveryMode: z.string().nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  recipientName: z.string().nullish(),
  recipientPhone: z.string().nullish(),
  pickupAt: z.string().nullish(),
});
export type SetDeliveryDto = z.infer<typeof setDeliverySchema>;

// Los cuerpos de las acciones nuevas: solo la forma. Un campo que falta es un 422 en su campo, y lo responde
// el caso de uso; solo un tipo equivocado es 400 (D5).
export const stepBackSchema = z.object({ from: z.string().nullish(), at: z.string().nullish() });
export type StepBackDto = z.infer<typeof stepBackSchema>;

export const problemSchema = z.object({ kind: z.string().nullish(), note: z.string().nullish() });
export type ProblemDto = z.infer<typeof problemSchema>;

export const returnSchema = z.object({
  reason: z.string().nullish(),
  note: z.string().nullish(),
  restockLines: z.array(z.number()).nullish(),
});
export type ReturnDto = z.infer<typeof returnSchema>;

// Los cuerpos de las cuatro rutas de una devolución (order-refunds D4): solo la forma, y todo `nullish`,
// también dentro de `lines`. Lo que falta, un monto que no es entero o una `key` que no es uuid es un 422
// en su campo, y lo responde el caso de uso; solo un tipo equivocado es 400.
const refundLineSchema = z.object({
  lineNo: z.number().nullish(),
  units: z.number().nullish(),
  restock: z.boolean().nullish(),
});

export const openRefundSchema = z.object({
  no: z.number().nullish(),
  kind: z.string().nullish(),
  lines: z.array(refundLineSchema).nullish(),
  amountCents: z.number().nullish(),
  note: z.string().nullish(),
});
export type OpenRefundDto = z.infer<typeof openRefundSchema>;

export const settleRefundSchema = z.object({
  amountCents: z.number().nullish(),
  method: z.string().nullish(),
  note: z.string().nullish(),
  key: z.string().nullish(),
});
export type SettleRefundDto = z.infer<typeof settleRefundSchema>;

export const reopenRefundSchema = z.object({ at: z.string().nullish() });
export type ReopenRefundDto = z.infer<typeof reopenRefundSchema>;

export const voidRefundSchema = z.object({ note: z.string().nullish(), key: z.string().nullish() });
export type VoidRefundDto = z.infer<typeof voidRefundSchema>;

// `note` y `tracking` son la excepción: sin la clave es 400, para que un cuerpo vacío no borre el texto.
// Null o un texto vacío sí lo borran.
export const noteSchema = z.object({ note: z.string().nullable() });
export type NoteDto = z.infer<typeof noteSchema>;

export const trackingSchema = z.object({ tracking: z.string().nullable() });
export type TrackingDto = z.infer<typeof trackingSchema>;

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

// El pedido de las rutas del personal: lo arma `DescribeStaffOrderUseCase` y no lleva el código de enlace.
export type OrderResponseDto = StaffOrderView;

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

import { z } from 'zod';
import type { PlaceWebOrderCommand } from '../../application/dtos/web-order.dtos.js';

// Solo la forma, como `createOrderSchema`: tipos y listas. Toda regla de negocio (nombre, E.164, SKU,
// unidades, `deliveryMode`, `ref`) la valida el caso de uso con 422 (D3, D11).
export const createWebOrderSchema = z.object({
  customer: z.object({ phone: z.string(), name: z.string().nullish() }),
  lines: z.array(z.object({ sku: z.string(), units: z.number().int() })),
  deliveryMode: z.string(),
  ref: z.string().nullish(),
});
export type CreateWebOrderDto = z.infer<typeof createWebOrderSchema>;

// Arma el comando de un pedido web: el nombre y el `ref` ausentes pasan a null.
export function toPlaceWebOrderCommand(
  body: CreateWebOrderDto,
  idempotencyKey: string | undefined
): PlaceWebOrderCommand {
  const { customer, lines, deliveryMode } = body;
  return {
    customer: { phone: customer.phone, name: customer.name ?? null },
    lines: lines.map(({ sku, units }) => ({ sku, units })),
    ...{ deliveryMode, ref: body.ref ?? null, idempotencyKey: idempotencyKey ?? null },
  };
}

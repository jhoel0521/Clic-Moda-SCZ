import { z } from 'zod';

// Solo la forma (D9): la página la valida el caso de uso con 422 en `page`, y el id lo valida el de
// reclamar con 404, así que aquí solo se pide que sean texto.
export const customerOrdersQuerySchema = z.object({ page: z.string().optional() });
export type CustomerOrdersQueryDto = z.infer<typeof customerOrdersQuerySchema>;

export const claimOrderBodySchema = z.object({ orderId: z.string() });
export type ClaimOrderBodyDto = z.infer<typeof claimOrderBodySchema>;

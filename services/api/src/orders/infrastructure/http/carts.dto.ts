import { z } from 'zod';
import type { CartReadResult, IssueCartCommand } from '../../application/dtos/cart.dtos.js';

// Solo la forma (D11 «400 o 422»): tipos y listas. Los máximos, las unidades mínimas y el `ref` los
// valida `IssueCartUseCase`, que responde 422 por campo. Un `price` que llegue se descarta aquí.
export const issueCartSchema = z.object({
  lines: z.array(z.object({ variantId: z.string(), units: z.number().int() })),
  ref: z.string().optional(),
});
export type IssueCartDto = z.infer<typeof issueCartSchema>;

export const toIssueCartCommand = (body: IssueCartDto): IssueCartCommand => ({
  lines: body.lines.map(({ variantId, units }) => ({ variantId, units })),
  ref: body.ref ?? null,
});

// La lectura de un código: el resultado del caso de uso tal cual (D9 «GET /carts/:code»), sin datos
// personales. Las fechas salen como texto ISO al serializar.
export type CartReadResponseDto = CartReadResult;
export const toCartReadResponse = (result: CartReadResult): CartReadResponseDto => result;

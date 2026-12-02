import { z } from 'zod';
import type { IssueCartCommand } from '../../application/dtos/cart.dtos.js';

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

import { z } from 'zod';

// Solo la forma (D14): `z.object` descarta las claves que no son `slug`, `sku` ni `units`. Los
// límites (50 líneas, 1 a 120 caracteres, 1 a 50 unidades, SKU repetido) los valida `SavedCart`.
export const cartSchema = z.object({
  lines: z.array(z.object({ slug: z.string(), sku: z.string(), units: z.number() })),
});
export type CartDto = z.infer<typeof cartSchema>;

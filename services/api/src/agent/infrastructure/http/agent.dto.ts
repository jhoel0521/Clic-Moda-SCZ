import { z } from 'zod';

// El cuerpo de `PUT /agent/texts/:key`: el largo lo valida el caso de uso (422 en `body`).
export const saveTextSchema = z.object({ body: z.string() });
export type SaveTextDto = z.infer<typeof saveTextSchema>;

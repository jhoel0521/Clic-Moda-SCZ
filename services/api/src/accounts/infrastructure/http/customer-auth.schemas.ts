import { z } from 'zod';

// Solo la forma (D9): el formato del correo y el largo de la contraseña los valida el caso de uso
// con 422 por campo.
export const credentialsSchema = z.object({ email: z.string(), password: z.string() });
export type CredentialsDto = z.infer<typeof credentialsSchema>;

export const resetSchema = z.object({ token: z.string(), password: z.string() });
export type ResetDto = z.infer<typeof resetSchema>;

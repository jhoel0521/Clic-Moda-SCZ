import { z } from 'zod';

// Solo la forma (D9): las reglas de nombre, WhatsApp y contraseña las valida el caso de uso con 422.
export const profileSchema = z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
});
export type ProfileDto = z.infer<typeof profileSchema>;

export const passwordSchema = z.object({ currentPassword: z.string(), newPassword: z.string() });
export type PasswordDto = z.infer<typeof passwordSchema>;

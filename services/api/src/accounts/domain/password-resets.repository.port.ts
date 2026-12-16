// Puerto de repositorio de los enlaces de contraseña: guarda solo el SHA-256 del token.
export interface PasswordResetsRepository {
  // En una transacción: borra los enlaces sin usar de la cuenta y los vencidos hace más de 30 días,
  // e inserta el nuevo. Así un enlace nuevo anula al anterior.
  issue(input: {
    accountId: string;
    tokenHash: string;
    createdBy: string;
    expiresAt: Date;
    now: Date;
  }): Promise<void>;
  // En una transacción: marca el enlace usado con una escritura condicional (sin fila, termina y da
  // null), pone el hash de la contraseña y borra las sesiones de la cuenta. No toca el Google.
  consume(input: { tokenHash: string; passwordHash: string; now: Date }): Promise<string | null>;
}

export const PASSWORD_RESETS_REPOSITORY = Symbol('PasswordResetsRepository');

// Puerto de servicio externo: tokens de un solo uso de los enlaces de contraseña.
export interface ResetTokensPort {
  // El token en claro (solo sale en la respuesta que lo crea) y su SHA-256 en hexadecimal.
  generate(): { token: string; hash: string };
  hash(token: string): string;
}

export const RESET_TOKENS = Symbol('ResetTokensPort');

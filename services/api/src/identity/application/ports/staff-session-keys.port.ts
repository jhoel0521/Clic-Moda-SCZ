export interface GeneratedStaffKey {
  // La clave completa: se entrega una sola vez a quien entra y nunca se guarda.
  key: string;
  // La parte pública: es la fila de la sesión.
  id: string;
  // SHA-256 de la clave completa: es lo único que se guarda.
  hash: string;
}

// Puerto de servicio externo: pertenece a la aplicación; la implementación vive en infrastructure.
export interface StaffSessionKeysPort {
  generate(): GeneratedStaffKey;
}

export const STAFF_SESSION_KEYS = Symbol('StaffSessionKeys');

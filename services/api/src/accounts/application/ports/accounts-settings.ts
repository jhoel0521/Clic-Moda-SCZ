// Configuración que necesitan los casos de uso de cuentas (la lee la raíz de composición).
export interface AccountsSettings {
  // Dirección pública de la tienda, sin barra final obligatoria.
  readonly shopPublicUrl: string;
}

export const ACCOUNTS_SETTINGS = Symbol('AccountsSettings');

// Configuración que necesitan los casos de uso del canal (la arma el módulo con `useFactory`).
export interface ChannelSettings {
  // Segundos de plazo de un mensaje reclamado o enviando.
  readonly leaseSeconds: number;
  // Tamaño máximo en bytes de un adjunto.
  readonly attachmentMaxBytes: number;
  // El adaptador elegido con CHANNEL_ADAPTER (hoy solo «simulator»).
  readonly adapter: string;
}

export const CHANNEL_SETTINGS = Symbol('ChannelSettings');

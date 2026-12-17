// Avisos en vivo: dicen que algo cambió en un tema, nunca qué cambió.
export interface LiveChangesPort {
  // Síncrono. Avisa a quienes miran el tema; nunca lanza.
  notify(topic: string): void;
  // Síncrono. Toma el lugar o lanza LiveLimitReachedError. Devuelve cómo soltarlo.
  watch(topic: string, owner: string | null, onChange: () => void): () => void;
}
export const LIVE_CHANGES = Symbol('LiveChangesPort');

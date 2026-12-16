import type { BusinessTextKey } from './agent-values.js';

// Un texto del negocio tal como lo lee el agente y el panel (D8).
export interface AgentText {
  readonly key: BusinessTextKey;
  readonly body: string;
  // Verdadero mientras nadie guardó uno: el texto es el genérico del código.
  readonly isDefault: boolean;
  readonly updatedAt: Date | null;
}

export interface AgentTextsRepository {
  // Los seis textos, siempre, en el orden de `BUSINESS_TEXT_KEYS`.
  all(): Promise<AgentText[]>;
  // Guarda el texto de una clave y devuelve cómo quedó; lo usa `admin-orders-crm`.
  save(key: BusinessTextKey, body: string, by: string | null, now: Date): Promise<AgentText>;
  // Borra el texto guardado de una clave y devuelve el genérico que vuelve a valer (admin-orders-crm D6).
  // Borrar uno que nadie guardó no cambia nada.
  remove(key: BusinessTextKey): Promise<AgentText>;
}

export const AGENT_TEXTS = Symbol('AgentTextsRepository');

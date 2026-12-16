import type { Conversation } from './entities/conversation.entity.js';
import type { ConversationState } from './value-objects/conversation-values.js';

export const CONVERSATIONS_PAGE_SIZE = 20;

// Una conversación con su último mensaje, tal como la lista el panel.
export interface ConversationListItem {
  readonly conversation: Conversation;
  readonly last: {
    readonly author: string;
    readonly body: string | null;
    readonly hasAttachment: boolean;
    readonly createdAt: Date;
  } | null;
}

export interface ConversationPage {
  readonly items: readonly ConversationListItem[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface ConversationsQuery {
  readonly page: number;
  readonly state?: ConversationState;
  readonly phone?: string;
}

export interface AgentSwitch {
  readonly enabled: boolean;
  readonly changedAt: Date;
  readonly changedBy: string | null;
}

export interface SwitchChange {
  readonly agentSwitch: AgentSwitch;
  // Cuántos chats pasaron a una persona al apagar (siempre 0 al encender).
  readonly handedOff: number;
}

// Lo que devuelve la función de `modify`: siempre la transición y, si quiere, más datos.
export interface Modifiable {
  readonly conversation: Conversation;
  readonly changed: boolean;
}

export interface ConversationsRepository {
  findById(id: string): Promise<Conversation | null>;
  // Por `updated_at` descendente, de 20 en 20; `state` filtra por estado y `phone` (E.164 exacto) por contacto.
  list(query: ConversationsQuery): Promise<ConversationPage>;
  // Bloquea la fila, aplica la función pura y guarda la conversación si `changed`. Si la función lanza,
  // no se guarda nada. Devuelve nulo si la conversación no existe.
  modify<T extends Modifiable>(
    id: string,
    apply: (conversation: Conversation) => T,
    now: Date
  ): Promise<T | null>;
  agentSwitch(): Promise<AgentSwitch>;
  // Al apagar, en la misma transacción, pasa a una persona (`AGENT_OFF`) solo los chats del agente que
  // esperan una respuesta; sin mensajes masivos. Encender no cambia ningún chat.
  setAgentSwitch(enabled: boolean, by: string | null, now: Date): Promise<SwitchChange>;
}

export const CONVERSATIONS_REPOSITORY = Symbol('ConversationsRepository');

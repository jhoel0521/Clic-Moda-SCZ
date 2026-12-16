// La historia de una conversación tal como la lee el agente (D4). Los mensajes llevan el texto de la clienta
// sin redactar: quien arma el prompt aplica `redactContact`. El contacto va aparte y no se manda al modelo.

export type HistoryAuthor = 'CUSTOMER' | 'AGENT' | 'STAFF';

export interface HistoryMessage {
  readonly author: HistoryAuthor;
  readonly text: string | null;
  // Un adjunto: se marca, nunca se leen sus bytes.
  readonly hasAttachment: boolean;
}

export interface HistoryContact {
  readonly phone: string;
  readonly name: string | null;
}

export interface ConversationHistory {
  readonly contact: HistoryContact;
  // Los últimos mensajes del chat, del más viejo al más nuevo, sin los del sistema.
  readonly messages: readonly HistoryMessage[];
  // El chat ya tiene un mensaje del agente que salió o va a salir: no hace falta el aviso (D3, paso 5).
  readonly hasAgentMessage: boolean;
}

export interface ConversationHistoryPort {
  // `null` si la conversación no existe.
  read(conversationId: string): Promise<ConversationHistory | null>;
}

export const CONVERSATION_HISTORY = Symbol('ConversationHistoryPort');

// Cuántos mensajes se leen.
export const HISTORY_LIMIT = 30;

import { randomUUID } from 'node:crypto';
import {
  HISTORY_LIMIT,
  type ConversationHistory,
  type ConversationHistoryPort,
  type HistoryAuthor,
  type HistoryContact,
} from '../application/ports/conversation-history.port.js';

// Lo que se siembra de un mensaje (los del sistema y los que no salieron no llegan al agente).
export interface SeedMessage {
  readonly author: HistoryAuthor | 'SYSTEM';
  readonly text: string | null;
  readonly attachment?: boolean;
  // Un borrador o un mensaje descartado no cuentan.
  readonly delivered?: boolean;
}

export class FakeConversationHistory implements ConversationHistoryPort {
  private readonly chats = new Map<string, { contact: HistoryContact; messages: SeedMessage[] }>();

  // Siembra una conversación y devuelve su id.
  seed(contact: HistoryContact, messages: readonly SeedMessage[]): string {
    const id = randomUUID();
    this.chats.set(id, { contact, messages: [...messages] });
    return id;
  }

  // Suma un mensaje al final de la conversación.
  append(conversationId: string, message: SeedMessage): void {
    this.chats.get(conversationId)?.messages.push(message);
  }

  async read(conversationId: string): Promise<ConversationHistory | null> {
    const chat = this.chats.get(conversationId);
    if (!chat) return null;
    const visible = chat.messages.filter((m) => m.author !== 'SYSTEM' && m.delivered !== false);
    return {
      contact: chat.contact,
      messages: visible.slice(-HISTORY_LIMIT).map((m) => ({
        author: m.author as HistoryAuthor,
        text: m.text,
        hasAttachment: m.attachment === true,
      })),
      hasAgentMessage: visible.some((m) => m.author === 'AGENT'),
    };
  }
}

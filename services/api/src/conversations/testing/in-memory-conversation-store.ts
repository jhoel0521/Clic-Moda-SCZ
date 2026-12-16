import { randomUUID } from 'node:crypto';
import type { ConversationMessage } from '../domain/entities/conversation-message.entity.js';
import type { Conversation } from '../domain/entities/conversation.entity.js';

export type MessageRecord = { -readonly [K in keyof ConversationMessage]: ConversationMessage[K] };

export interface AttachmentRecord {
  readonly id: string;
  readonly conversationId: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly bytes: Uint8Array;
}

// Estado compartido de los dos fakes (las tablas de `conversations` en memoria). Todo lo que hace un
// método del fake ocurre sin esperar nada, así que cada método es atómico como una transacción.
export class InMemoryConversationStore {
  readonly conversations = new Map<string, Conversation>();
  readonly messages: MessageRecord[] = [];
  readonly attachments = new Map<string, AttachmentRecord>();
  agent = { enabled: true, changedAt: new Date(0), changedBy: null as string | null };
  // Métodos que fallan una vez, para probar la caída entre enviar y marcar.
  readonly failOnce = new Set<string>();
  private seq = 0;

  newId(): string {
    return randomUUID();
  }

  nextSeq(): number {
    return ++this.seq;
  }

  // Lanza una vez si la prueba lo pidió con `failNext`.
  checkFailure(method: string): void {
    if (this.failOnce.delete(method)) throw new Error(`Fallo inyectado en ${method}`);
  }

  lastMessageOf(conversationId: string): MessageRecord | null {
    const own = this.messages.filter((m) => m.conversationId === conversationId);
    return own.reduce<MessageRecord | null>(
      (best, m) => (!best || m.seq > best.seq ? m : best),
      null
    );
  }

  find(id: string): MessageRecord | null {
    return this.messages.find((m) => m.id === id) ?? null;
  }
}

export const copyOf = (record: MessageRecord): ConversationMessage => ({ ...record });

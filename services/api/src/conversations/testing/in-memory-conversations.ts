import {
  type AgentSwitch,
  CONVERSATIONS_PAGE_SIZE,
  type ConversationListItem,
  type ConversationPage,
  type ConversationsQuery,
  type ConversationsRepository,
  type Modifiable,
  type SwitchChange,
} from '../domain/conversations.repository.port.js';
import { Conversation } from '../domain/entities/conversation.entity.js';
import { WINDOW_MS } from '../domain/value-objects/conversation-values.js';
import type { InMemoryConversationStore } from './in-memory-conversation-store.js';

export class InMemoryConversations implements ConversationsRepository {
  constructor(private readonly store: InMemoryConversationStore) {}

  async findById(id: string): Promise<Conversation | null> {
    return this.store.conversations.get(id) ?? null;
  }

  async list(query: ConversationsQuery): Promise<ConversationPage> {
    const all = [...this.store.conversations.values()]
      .filter((c) => !query.state || c.state === query.state)
      .filter((c) => !query.phone || c.contactPhone === query.phone)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    const start = (query.page - 1) * CONVERSATIONS_PAGE_SIZE;
    const items = all.slice(start, start + CONVERSATIONS_PAGE_SIZE).map((c) => this.itemOf(c));
    return { items, page: query.page, pageSize: CONVERSATIONS_PAGE_SIZE, total: all.length };
  }

  async modify<T extends Modifiable>(
    id: string,
    apply: (conversation: Conversation) => T,
    _now: Date
  ): Promise<T | null> {
    const current = this.store.conversations.get(id);
    if (!current) return null;
    const result = apply(current);
    if (result.changed) this.store.conversations.set(id, result.conversation);
    return result;
  }

  async agentSwitch(): Promise<AgentSwitch> {
    return { ...this.store.agent };
  }

  async setAgentSwitch(enabled: boolean, by: string | null, now: Date): Promise<SwitchChange> {
    this.store.agent = { enabled, changedAt: now, changedBy: by };
    const handedOff = enabled ? 0 : this.handOffWaiting(now);
    return { agentSwitch: { ...this.store.agent }, handedOff };
  }

  private itemOf(conversation: Conversation): ConversationListItem {
    const last = this.store.lastMessageOf(conversation.id);
    if (!last) return { conversation, last: null };
    const { author, body, createdAt } = last;
    return {
      conversation,
      last: { author, body, hasAttachment: last.attachmentId !== null, createdAt },
    };
  }

  // Los chats del agente que esperan una respuesta pasan a una persona con AGENT_OFF.
  private handOffWaiting(now: Date): number {
    let count = 0;
    for (const conversation of this.store.conversations.values()) {
      if (conversation.state !== 'AGENT' || !this.waitsForReply(conversation, now)) continue;
      const { conversation: next } = conversation.handOff('AGENT_OFF', now);
      this.store.conversations.set(conversation.id, next);
      count++;
    }
    return count;
  }

  private waitsForReply(conversation: Conversation, now: Date): boolean {
    const unprocessed = this.store.messages.some(
      (m) =>
        m.conversationId === conversation.id &&
        m.direction === 'IN' &&
        (m.status === 'PENDING' || m.status === 'PROCESSING')
    );
    if (unprocessed) return true;
    const last = this.store.lastMessageOf(conversation.id);
    return (
      last !== null &&
      last.author === 'CUSTOMER' &&
      now.getTime() - last.createdAt.getTime() < WINDOW_MS
    );
  }
}

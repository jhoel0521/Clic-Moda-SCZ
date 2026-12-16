import { FakeClock } from '../../shared/testing/fake-clock.js';
import type { ConversationsHarness } from './conversation-contract-support.js';
import { InMemoryConversationMessages } from './in-memory-conversation-messages.js';
import { InMemoryConversationStore } from './in-memory-conversation-store.js';
import { InMemoryConversations } from './in-memory-conversations.js';

export interface InMemoryConversationsHarness extends ConversationsHarness {
  messages: InMemoryConversationMessages;
  store: InMemoryConversationStore;
}

// Los dos fakes sobre un mismo estado, vacíos, y un reloj controlable.
export function makeInMemoryConversations(
  clock: FakeClock = new FakeClock()
): InMemoryConversationsHarness {
  const store = new InMemoryConversationStore();
  return {
    conversations: new InMemoryConversations(store),
    messages: new InMemoryConversationMessages(store),
    clock,
    store,
  };
}

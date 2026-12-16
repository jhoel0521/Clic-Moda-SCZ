import { conversationMessagesContract } from './conversation-messages.contract.js';
import { conversationsContract } from './conversations.contract.js';
import { makeInMemoryConversations } from './in-memory-conversations-harness.js';
import { receiveMessage, staffMessage } from './conversation-contract-support.js';

conversationsContract('fake en memoria', () => makeInMemoryConversations());
conversationMessagesContract('fake en memoria', () => makeInMemoryConversations());

describe('InMemoryConversationMessages: fallos inyectados', () => {
  it('failNext(markSent) hace fallar una sola vez y deja el mensaje enviando', async () => {
    const h = makeInMemoryConversations();
    const { conversationId } = await receiveMessage(h, 1);
    const staff = await staffMessage(h, conversationId);
    await h.messages.claimOutbound(staff.id, h.clock.now());
    h.messages.failNext('markSent');

    await expect(h.messages.markSent(staff.id, 'p-1', h.clock.now())).rejects.toThrow();
    expect((await h.messages.findById(staff.id))?.status).toBe('SENDING');
    expect(await h.messages.markSent(staff.id, 'p-1', h.clock.now())).toBe(true);
  });
});

import { conversationHistoryContract } from './conversation-history.contract.js';
import { FakeConversationHistory } from './fake-conversation-history.js';

conversationHistoryContract('fake en memoria', async () => {
  const history = new FakeConversationHistory();
  return { history, seed: async (contact, messages) => history.seed(contact, messages) };
});

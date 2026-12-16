import { randomUUID } from 'node:crypto';
import { agentRunsContract } from './agent-runs.contract.js';
import { agentTextsContract } from './agent-texts.contract.js';
import { InMemoryAgentRuns } from './in-memory-agent-runs.js';
import { InMemoryAgentTexts } from './in-memory-agent-texts.js';

agentTextsContract('fake en memoria', async () => new InMemoryAgentTexts());
agentRunsContract('fake en memoria', async () => ({
  runs: new InMemoryAgentRuns(),
  newConversation: async () => randomUUID(),
}));

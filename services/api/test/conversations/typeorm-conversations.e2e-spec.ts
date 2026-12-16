import { DataSource } from 'typeorm';
import { TypeOrmConversationMessages } from '../../src/conversations/infrastructure/persistence/typeorm-conversation-messages.js';
import { TypeOrmConversationsRepository } from '../../src/conversations/infrastructure/persistence/typeorm-conversations.repository.js';
import { conversationMessagesContract } from '../../src/conversations/testing/conversation-messages.contract.js';
import { conversationsContract } from '../../src/conversations/testing/conversations.contract.js';
import type { ConversationsHarness } from '../../src/conversations/testing/conversation-contract-support.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { newDataSource } from '../inventory/legacy-migrations.js';
import { assertTestDatabase } from '../support/db.js';
import { concurrencyCases } from './conversations-concurrency.js';

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
  await assertTestDatabase(db);
});

afterAll(async () => {
  await db.destroy();
});

// Cada caso parte de las cuatro tablas de datos vacías y del agente encendido (sin tocar otras tablas).
async function make(): Promise<ConversationsHarness> {
  await db.query('TRUNCATE chat_attachments, conversation_messages, conversations CASCADE');
  await db.query(
    `UPDATE channel_settings SET agent_enabled = true, changed_at = now(), changed_by = NULL WHERE id = 1`
  );
  return {
    conversations: new TypeOrmConversationsRepository(db),
    messages: new TypeOrmConversationMessages(db),
    clock: new FakeClock(),
  };
}

conversationsContract('Postgres', make);
conversationMessagesContract('Postgres', make);
concurrencyCases(make);

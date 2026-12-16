import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { SqlConversationHistory } from '../../src/agent/infrastructure/conversations/sql-conversation-history.js';
import { conversationHistoryContract } from '../../src/agent/testing/conversation-history.contract.js';
import type { SeedMessage } from '../../src/agent/testing/fake-conversation-history.js';
import { newDataSource } from '../inventory/legacy-migrations.js';
import { assertTestDatabase } from '../support/db.js';

let db: DataSource;

async function insertAttachment(conversationId: string): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO chat_attachments (id, conversation_id, content_type, size_bytes, bytes)
     VALUES ($1, $2, 'image/jpeg', 3, $3)`,
    [id, conversationId, Buffer.from([1, 2, 3])]
  );
  return id;
}

async function insertMessage(conversationId: string, message: SeedMessage): Promise<void> {
  const inbound = message.author === 'CUSTOMER';
  const status = inbound ? 'DONE' : message.delivered === false ? 'DRAFT' : 'SENT';
  const attachmentId = message.attachment ? await insertAttachment(conversationId) : null;
  await db.query(
    `INSERT INTO conversation_messages
       (id, conversation_id, channel, direction, author, body, attachment_id, external_id, status)
     VALUES ($1, $2, 'SIMULATOR', $3, $4, $5, $6, $7, $8)`,
    [
      ...[randomUUID(), conversationId, inbound ? 'IN' : 'OUT', message.author, message.text],
      ...[attachmentId, inbound ? randomUUID() : null, status],
    ]
  );
}

async function seed(
  contact: { phone: string; name: string | null },
  messages: SeedMessage[]
): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO conversations (id, channel, contact_phone, contact_name, state, state_since)
     VALUES ($1, 'SIMULATOR', $2, $3, 'AGENT', now())`,
    [id, contact.phone, contact.name]
  );
  for (const message of messages) await insertMessage(id, message);
  return id;
}

beforeAll(async () => {
  db = await newDataSource();
  await assertTestDatabase(db);
});
afterAll(async () => {
  await db.destroy();
});

conversationHistoryContract('Postgres', async () => {
  await db.query('TRUNCATE chat_attachments, conversation_messages, conversations CASCADE');
  return { history: new SqlConversationHistory(db), seed };
});

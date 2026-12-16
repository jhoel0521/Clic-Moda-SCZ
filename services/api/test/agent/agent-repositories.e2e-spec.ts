import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { TypeOrmAgentRuns } from '../../src/agent/infrastructure/persistence/typeorm-agent-runs.js';
import { TypeOrmAgentTexts } from '../../src/agent/infrastructure/persistence/typeorm-agent-texts.js';
import { agentRunsContract } from '../../src/agent/testing/agent-runs.contract.js';
import { agentTextsContract } from '../../src/agent/testing/agent-texts.contract.js';
import { newDataSource } from '../inventory/legacy-migrations.js';
import { assertTestDatabase } from '../support/db.js';

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
  await assertTestDatabase(db);
});
afterAll(async () => {
  await db.destroy();
});

// Cada caso parte de las tablas del chat y del agente vacías.
async function clean(): Promise<void> {
  await db.query(
    'TRUNCATE agent_texts, chat_attachments, conversation_messages, conversations CASCADE'
  );
}

async function newConversation(): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO conversations (id, channel, contact_phone, state, state_since)
     VALUES ($1, 'SIMULATOR', $2, 'AGENT', now())`,
    [id, `+5917${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`]
  );
  return id;
}

agentTextsContract('Postgres', async () => {
  await clean();
  return new TypeOrmAgentTexts(db);
});

agentRunsContract('Postgres', async () => {
  await clean();
  return { runs: new TypeOrmAgentRuns(db), newConversation };
});

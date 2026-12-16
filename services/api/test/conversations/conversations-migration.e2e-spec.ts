import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'CreateConversations1795400000001';
const TABLES = [
  'conversations',
  'chat_attachments',
  'conversation_messages',
  'channel_settings',
  'simulator_deliveries',
];
const RETENTION_COLUMNS = ['conversations_deleted', 'conversations_held_by_case'];

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

async function existing(): Promise<string[]> {
  const rows: { tablename: string }[] = await db.query(
    'SELECT tablename FROM pg_tables WHERE tablename = ANY($1)',
    [TABLES]
  );
  return rows.map((row) => row.tablename).sort();
}

// Las dos columnas de `retention_runs` (la tabla la crea privacy-retention: puede no existir).
async function retentionColumns(): Promise<string[]> {
  const rows: { column_name: string }[] = await db.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'retention_runs' AND column_name = ANY($1)`,
    [RETENTION_COLUMNS]
  );
  return rows.map((row) => row.column_name).sort();
}

async function retentionRunsExists(): Promise<boolean> {
  const rows: unknown[] = await db.query(
    `SELECT 1 FROM pg_tables WHERE tablename = 'retention_runs'`
  );
  return rows.length > 0;
}

async function insertConversation(phone = '+59171234567'): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO conversations (id, channel, contact_phone, state, state_since)
     VALUES ($1, 'SIMULATOR', $2, 'AGENT', now())`,
    [id, phone]
  );
  return id;
}

interface MessageSeed {
  direction: string;
  author: string;
  status: string;
  externalId?: string | null;
  replyTo?: string | null;
}

function insertMessage(conversationId: string, seed: MessageSeed): Promise<unknown> {
  return db.query(
    `INSERT INTO conversation_messages
       (id, conversation_id, channel, direction, author, body, external_id, status, reply_to)
     VALUES ($1, $2, 'SIMULATOR', $3, $4, 'Hola', $5, $6, $7)`,
    [
      randomUUID(),
      conversationId,
      seed.direction,
      seed.author,
      seed.externalId ?? null,
      seed.status,
      seed.replyTo ?? null,
    ]
  );
}

function undoAndRedoCases(): void {
  it('deshace y vuelve a crear las cinco tablas', async () => {
    expect(await existing()).toEqual([...TABLES].sort());

    await undoUntil(db, MIGRATION);
    expect(await existing()).toEqual([]);
    expect(await retentionColumns()).toEqual([]);

    await restoreMigrations(db);
    expect(await existing()).toEqual([...TABLES].sort());
  });

  it('con retention_runs, las dos columnas van y vienen con la migración', async () => {
    if (!(await retentionRunsExists())) return;
    expect(await retentionColumns()).toEqual([...RETENTION_COLUMNS].sort());

    await undoUntil(db, MIGRATION);
    expect(await retentionRunsExists()).toBe(true);
    expect(await retentionColumns()).toEqual([]);

    await restoreMigrations(db);
    expect(await retentionColumns()).toEqual([...RETENTION_COLUMNS].sort());
  });

  it('la migración deja la fila de channel_settings con el agente encendido', async () => {
    await undoUntil(db, MIGRATION);
    await restoreMigrations(db);

    const rows = await db.query('SELECT id, agent_enabled FROM channel_settings');
    expect(rows).toEqual([{ id: 1, agent_enabled: true }]);
  });
}

function checkCases(): void {
  it('el CHECK rechaza un mensaje IN con estado SENT', async () => {
    const id = await insertConversation();

    await expect(
      insertMessage(id, { direction: 'IN', author: 'CUSTOMER', status: 'SENT', externalId: 'a-1' })
    ).rejects.toThrow('CK_conversation_messages_status');
  });

  it('el CHECK rechaza un mensaje OUT con estado PROCESSING', async () => {
    const id = await insertConversation();

    await expect(
      insertMessage(id, { direction: 'OUT', author: 'AGENT', status: 'PROCESSING' })
    ).rejects.toThrow('CK_conversation_messages_status');
  });

  it('una segunda fila de channel_settings no entra', async () => {
    await expect(db.query('INSERT INTO channel_settings (id) VALUES (2)')).rejects.toThrow(
      'CK_channel_settings_single'
    );
  });
}

function uniqueCases(): void {
  it('UQ_conversation_messages_external rechaza el mismo id externo de entrada', async () => {
    const id = await insertConversation();
    const seed = { direction: 'IN', author: 'CUSTOMER', status: 'PENDING', externalId: 'ext-1' };
    await insertMessage(id, seed);

    await expect(insertMessage(id, seed)).rejects.toThrow('UQ_conversation_messages_external');
  });

  it('UQ_conversation_messages_reply rechaza dos respuestas del agente al mismo mensaje', async () => {
    const id = await insertConversation();
    const replyTo = randomUUID();
    const reply = { direction: 'OUT', author: 'AGENT', status: 'PENDING', replyTo };
    await insertMessage(id, reply);

    await expect(insertMessage(id, reply)).rejects.toThrow('UQ_conversation_messages_reply');
  });

  it('el agente y el sistema pueden responder al mismo mensaje', async () => {
    const id = await insertConversation();
    const replyTo = randomUUID();
    await insertMessage(id, { direction: 'OUT', author: 'AGENT', status: 'PENDING', replyTo });

    await insertMessage(id, { direction: 'OUT', author: 'SYSTEM', status: 'PENDING', replyTo });
  });
}

describe('migración del canal de chat', () => {
  beforeEach(async () => {
    await restoreMigrations(db);
    await truncateAll(db);
  });

  undoAndRedoCases();
  checkCases();
  uniqueCases();
});

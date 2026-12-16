import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'AddCaseBoard1795400000003';
const COLUMNS: Record<string, string[]> = {
  conversations: ['taken_by', 'taken_at'],
  stock_reservations: ['held_since', 'attachment_extended_at'],
  conversation_messages: [
    'reviewed_by',
    'reviewed_at',
    'review_outcome',
    'review_reason',
    'original_body',
  ],
};

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await restoreMigrations(db);
  await db.destroy();
});

beforeEach(async () => {
  await truncateAll(db);
});

async function columnsOf(table: string): Promise<string[]> {
  const rows: { column_name: string }[] = await db.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = $1 AND column_name = ANY($2)`,
    [table, COLUMNS[table]]
  );
  return rows.map((row) => row.column_name).sort();
}

async function insertConversation(taken: [string | null, Date | null]): Promise<unknown> {
  return db.query(
    `INSERT INTO conversations (id, channel, contact_phone, state, state_since, taken_by, taken_at)
     VALUES ($1, 'SIMULATOR', '+59171234567', 'PERSON', now(), $2, $3)`,
    [randomUUID(), ...taken]
  );
}

async function insertDraft(outcome: string | null): Promise<unknown> {
  const conversationId = randomUUID();
  await db.query(
    `INSERT INTO conversations (id, channel, contact_phone, state, state_since)
     VALUES ($1, 'SIMULATOR', '+59171234568', 'AGENT', now())`,
    [conversationId]
  );
  return db.query(
    `INSERT INTO conversation_messages
       (id, conversation_id, channel, direction, author, body, status, review_outcome)
     VALUES ($1, $2, 'SIMULATOR', 'OUT', 'AGENT', 'Hola', 'DRAFT', $3)`,
    [randomUUID(), conversationId, outcome]
  );
}

function undoCases(): void {
  it('deshace y vuelve a crear las columnas de las tres tablas', async () => {
    for (const table of Object.keys(COLUMNS))
      expect(await columnsOf(table)).toHaveLength(COLUMNS[table].length);

    await undoUntil(db, MIGRATION);
    for (const table of Object.keys(COLUMNS)) expect(await columnsOf(table)).toEqual([]);

    await restoreMigrations(db);
    for (const table of Object.keys(COLUMNS))
      expect(await columnsOf(table)).toHaveLength(COLUMNS[table].length);
  });

  it('deshacerla no toca las tablas de la migración anterior', async () => {
    await undoUntil(db, MIGRATION);

    const rows = await db.query(`SELECT 1 FROM pg_tables WHERE tablename = 'conversations'`);
    expect(rows).toHaveLength(1);
    await restoreMigrations(db);
  });
}

function checkCases(): void {
  it('CK_conversations_taken rechaza taken_by sin taken_at', async () => {
    await expect(insertConversation([randomUUID(), null])).rejects.toThrow(
      'CK_conversations_taken'
    );
  });

  it('CK_conversations_taken rechaza taken_at sin taken_by', async () => {
    await expect(insertConversation([null, new Date()])).rejects.toThrow('CK_conversations_taken');
  });

  it('CK_conversations_taken acepta los dos nulos y los dos con valor', async () => {
    await insertConversation([null, null]);
    await db.query('DELETE FROM conversations');

    await expect(insertConversation([randomUUID(), new Date()])).resolves.toBeDefined();
  });

  it('el CHECK de review_outcome rechaza OTRO y acepta los tres valores', async () => {
    await expect(insertDraft('OTRO')).rejects.toThrow('CK_conversation_messages_review_outcome');

    for (const outcome of ['APPROVED', 'EDITED', 'REJECTED']) {
      await db.query('DELETE FROM conversations');
      await expect(insertDraft(outcome)).resolves.toBeDefined();
    }
  });
}

describe('AddCaseBoard (migración)', () => {
  describe('deshacer y volver', undoCases);
  describe('restricciones', checkCases);
});

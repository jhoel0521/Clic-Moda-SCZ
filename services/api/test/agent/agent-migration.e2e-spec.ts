import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { newDataSource, restoreMigrations, undoUntil } from '../inventory/legacy-migrations.js';
import { truncateAll } from '../support/db.js';

const MIGRATION = 'CreateAgent1795400000002';
const TABLES = ['agent_runs', 'agent_model_calls', 'agent_tool_calls', 'agent_texts'];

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

async function existing(): Promise<string[]> {
  const rows: { tablename: string }[] = await db.query(
    'SELECT tablename FROM pg_tables WHERE tablename = ANY($1)',
    [TABLES]
  );
  return rows.map((row) => row.tablename).sort();
}

async function agentLogsColumn(): Promise<boolean> {
  const rows: unknown[] = await db.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_name = 'retention_runs' AND column_name = 'agent_logs_cleared'`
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

async function insertRun(conversationId: string, inboundId = randomUUID()): Promise<string> {
  const id = randomUUID();
  await db.query(
    `INSERT INTO agent_runs (id, conversation_id, inbound_message_id, outcome)
     VALUES ($1, $2, $3, 'REPLY')`,
    [id, conversationId, inboundId]
  );
  return id;
}

async function insertCalls(runId: string, conversationId: string): Promise<void> {
  await db.query(
    `INSERT INTO agent_model_calls (id, run_id, request, response)
     VALUES ($1, $2, '{"a":1}', '{"b":2}')`,
    [randomUUID(), runId]
  );
  await db.query(
    `INSERT INTO agent_tool_calls (id, run_id, conversation_id, name, arguments, valid, result)
     VALUES ($1, $2, $3, 'search_models', '{"query":"bota"}', true, '{"items":[]}')`,
    [randomUUID(), runId, conversationId]
  );
}

const count = async (table: string): Promise<number> =>
  Number((await db.query(`SELECT count(*) AS n FROM ${table}`))[0].n);

function undoAndRedoCases(): void {
  it('deshace y vuelve a crear las cuatro tablas, sin tocar las de conversations', async () => {
    expect(await existing()).toEqual([...TABLES].sort());

    await undoUntil(db, MIGRATION);
    expect(await existing()).toEqual([]);
    const chats = await db.query(`SELECT 1 FROM pg_tables WHERE tablename = 'conversations'`);
    expect(chats).toHaveLength(1);

    await restoreMigrations(db);
    expect(await existing()).toEqual([...TABLES].sort());
  });

  it('la columna de retention_runs va y viene con la migración', async () => {
    expect(await agentLogsColumn()).toBe(true);

    await undoUntil(db, MIGRATION);
    expect(await agentLogsColumn()).toBe(false);

    await restoreMigrations(db);
    expect(await agentLogsColumn()).toBe(true);
  });
}

function constraintCases(): void {
  it('el CHECK de agent_texts.key rechaza OTRO', async () => {
    await expect(
      db.query(`INSERT INTO agent_texts (key, body) VALUES ('OTRO', 'x')`)
    ).rejects.toThrow('CK_agent_texts_key');
    await db.query(`INSERT INTO agent_texts (key, body) VALUES ('ENVIOS', 'x')`);
    expect(await count('agent_texts')).toBe(1);
  });

  it('el CHECK de agent_texts.body rechaza más de 4000 caracteres', async () => {
    await expect(
      db.query(`INSERT INTO agent_texts (key, body) VALUES ('PAGOS', $1)`, ['x'.repeat(4001)])
    ).rejects.toThrow('CK_agent_texts_body');
  });
}

function runConstraintCases(): void {
  it('el CHECK de agent_runs.outcome rechaza un resultado desconocido', async () => {
    const conversationId = await insertConversation();

    await expect(
      db.query(
        `INSERT INTO agent_runs (id, conversation_id, inbound_message_id, outcome)
         VALUES ($1, $2, $3, 'OTRO')`,
        [randomUUID(), conversationId, randomUUID()]
      )
    ).rejects.toThrow('CK_agent_runs_outcome');
  });

  it('un mensaje entrante repetido no admite una segunda corrida', async () => {
    const conversationId = await insertConversation();
    const inboundId = randomUUID();
    await insertRun(conversationId, inboundId);

    await expect(insertRun(conversationId, inboundId)).rejects.toThrow('UQ_agent_runs_inbound');
  });
}

function referenceCases(): void {
  it('una corrida con una conversación que no existe falla', async () => {
    await expect(insertRun(randomUUID())).rejects.toThrow('FK_agent_runs_conversation');
  });

  it('la solicitud y la respuesta de una llamada al modelo admiten nulo', async () => {
    const runId = await insertRun(await insertConversation());
    await db.query(
      `INSERT INTO agent_model_calls (id, run_id, request, response) VALUES ($1, $2, NULL, NULL)`,
      [randomUUID(), runId]
    );

    expect(await count('agent_model_calls')).toBe(1);
  });
}

function cascadeCases(): void {
  // DR «Chat purged with agent runs», lado de la base
  it('borrar una conversación borra sus corridas y sus llamadas', async () => {
    const conversationId = await insertConversation();
    const other = await insertConversation('+59170000002');
    const runId = await insertRun(conversationId);
    await insertCalls(runId, conversationId);
    await insertCalls(await insertRun(other), other);

    await db.query('DELETE FROM conversations WHERE id = $1', [conversationId]);

    expect(await count('agent_runs')).toBe(1);
    expect(await count('agent_model_calls')).toBe(1);
    expect(await count('agent_tool_calls')).toBe(1);
  });

  it('truncateAll sigue vaciando todo', async () => {
    const conversationId = await insertConversation();
    await insertCalls(await insertRun(conversationId), conversationId);
    await db.query(`INSERT INTO agent_texts (key, body) VALUES ('ENVIOS', 'x')`);

    await truncateAll(db);

    for (const table of TABLES) expect(await count(table)).toBe(0);
  });
}

describe('migración del agente: tablas y esquema', () => {
  undoAndRedoCases();
});

describe('migración del agente: restricciones', () => {
  constraintCases();
  runConstraintCases();
  referenceCases();
});

describe('migración del agente: borrado en cascada', () => {
  cascadeCases();
});

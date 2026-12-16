import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { SqlRetentionRepository } from '../../src/privacy/infrastructure/persistence/sql-retention.repository.js';
import { CUTOFFS, daysAgo } from '../../src/privacy/testing/retention-contract-types.js';
import { retentionRepositoryContract } from '../../src/privacy/testing/retention-repository.contract.js';
import { newDataSource } from '../inventory/legacy-migrations.js';
import { emptyDatabase, insertAgentRun, sqlRetentionHarness } from './retention-sql.js';

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await db.destroy();
});

// La MISMA suite que corre contra el fake, ahora contra Postgres; primero van los casos que siembran y leen.
retentionRepositoryContract('Postgres', async () => {
  await emptyDatabase(db);
  return sqlRetentionHarness(db, new SqlRetentionRepository(db));
});

const AGENT_CHAT_PHONE = '+59170001234';

// DR «Chat purged with agent runs»: la pasada real de los chats se lleva sus corridas y llamadas.
describe('chat borrado por plazo con registros del agente', () => {
  it('no queda ninguna corrida, llamada al modelo ni llamada a herramienta', async () => {
    const { repo, seed } = await emptyThenHarness();
    const chat = await seed.conversation({ lastMessageAt: daysAgo(91), phone: AGENT_CHAT_PHONE });
    await seedAgentRecords(chat);

    const deleted = await repo.purgeConversations(CUTOFFS);

    expect(deleted).toBe(1);
    for (const table of ['agent_runs', 'agent_model_calls', 'agent_tool_calls']) {
      expect(await rowsIn(table)).toBe(0);
    }
  });
});

async function emptyThenHarness() {
  await emptyDatabase(db);
  return sqlRetentionHarness(db, new SqlRetentionRepository(db));
}

const rowsIn = async (table: string): Promise<number> =>
  (await db.query(`SELECT count(*)::int AS n FROM ${table}`))[0].n;

async function seedAgentRecords(chat: string): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const run = await insertAgentRun(db, chat);
    for (let c = 0; c < 2; c++) {
      await db.query('INSERT INTO agent_model_calls (id, run_id) VALUES ($1, $2)', [
        randomUUID(),
        run,
      ]);
      await db.query(
        `INSERT INTO agent_tool_calls (id, run_id, conversation_id, name, valid)
         VALUES ($1, $2, $3, 'find_product', true)`,
        [randomUUID(), run, chat]
      );
    }
  }
}

describe('vaciar los registros del agente y el gasto del mes', () => {
  it('la suma de cost_micro_usd y de tokens no cambia después de vaciar', async () => {
    const { repo, seed } = await emptyThenHarness();
    for (const [age, cost] of [
      [120, 300],
      [91, 200],
      [10, 100],
    ] as const) {
      await seed.agentCall({ createdAt: daysAgo(age), costMicroUsd: cost });
    }
    const sum = async () =>
      (
        await db.query(
          'SELECT sum(cost_micro_usd)::int AS c, sum(input_tokens)::int AS t FROM agent_model_calls'
        )
      )[0];
    const before = await sum();

    expect(await repo.clearAgentLogs(CUTOFFS)).toBe(2);

    expect(await sum()).toEqual(before);
    expect(before).toEqual({ c: 600, t: 300 });
  });
});

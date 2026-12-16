import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { CHANNEL } from '../../src/conversations/application/ports/channel.port.js';
import { RecordingChannel } from '../../src/conversations/testing/recording-channel.js';
import { resetChats } from '../conversations/chat-api.js';
import { seedTokens, startApp } from '../support/http.js';
import type { AgentCase } from './cases/case-format.js';
import { CASE_FILES, loadCases } from './cases/case-world.js';
import { seedAgentCatalog } from './fixtures/seed-agent-catalog.js';
import {
  buildReport,
  P95_LIMIT_MS,
  type CalledTool,
  type EvalCase,
} from './support/eval-report.js';
import { sendTurn, withSettlePump } from './support/send-turn.js';

const RUNS = 3;
const KEY = process.env.DEEPSEEK_API_KEY;

interface Eval {
  app: INestApplication<App>;
  token: string;
}

// Todas las corridas: cada caso de los dos archivos, en orden, tantas veces como RUNS.
async function playAll(world: Eval): Promise<EvalCase[]> {
  const results: EvalCase[] = [];
  for (let run = 1; run <= RUNS; run += 1) {
    for (const file of CASE_FILES) {
      for (const item of loadCases(file)) results.push(await play(world, item, file, run));
    }
  }
  return results;
}

function evalCases(get: () => Eval): void {
  it('corre los casos, comprueba las herramientas y escribe el informe', async () => {
    const report = buildReport(await playAll(get()), new Date());
    mkdirSync('reports', { recursive: true });
    const name = `agent-eval-${report.generatedAt.slice(0, 10)}.json`;
    writeFileSync(join('reports', name), JSON.stringify(report, null, 2));

    for (const summary of report.summary) {
      expect(summary.builderToolsOk, report.text).toBe(summary.builderCases);
      expect(summary.p95Ms, report.text).toBeLessThanOrEqual(P95_LIMIT_MS);
    }
  }, 3_600_000);
}

// La evaluación con DeepSeek (D12). Sin `DEEPSEEK_API_KEY` se salta; con ella corre con `pnpm agent:eval`.
describe.skipIf(!KEY)('evaluación con DeepSeek: 40 casos, 3 corridas', () => {
  const world = {} as Eval;
  beforeAll(async () => {
    world.app = await startApp({
      env: {
        ...{ AGENT_MODEL: 'deepseek', AGENT_MODE: 'autonomous', DEEPSEEK_API_KEY: KEY ?? '' },
        ORDER_SETTLE_WAIT_MS: '5000',
      },
      overrides: [{ token: CHANNEL, useValue: new RecordingChannel() }],
    });
    world.token = (await seedTokens(world.app)).gerente;
    await seedAgentCatalog(world.app, { truncate: false });
  }, 60_000);
  afterAll(async () => {
    await world.app.close();
  });

  evalCases(() => world);
});

// Juega un caso (sus turnos) y lee de la base lo que hizo la última corrida: herramientas, latencia y costo.
async function play(world: Eval, item: AgentCase, file: string, run: number): Promise<EvalCase> {
  await resetChats(world.app);
  await withSettlePump(world.app, async () => {
    for (const turn of item.turns) await sendTurn(world.app, world.token, item, turn);
  });
  const base = {
    id: item.id,
    file,
    builder: file === 'builder.json',
    run,
    expected: item.expect.tools,
  };
  return { ...base, ...(await lastRun(world.app.get(DataSource))) };
}

async function lastRun(db: DataSource) {
  const runs: { id: string; latency_ms: number }[] = await db.query(
    'SELECT id, latency_ms FROM agent_runs ORDER BY created_at DESC LIMIT 1'
  );
  const last = runs[0];
  if (!last) return { called: [], latencyMs: 0, costUsd: 0 };
  return {
    called: await calledTools(db, last.id),
    latencyMs: last.latency_ms,
    costUsd: await costOf(db, last.id),
  };
}

async function calledTools(db: DataSource, runId: string): Promise<CalledTool[]> {
  const rows: { name: string; arguments: Record<string, unknown> | null; valid: boolean }[] =
    await db.query(
      'SELECT name, arguments, valid FROM agent_tool_calls WHERE run_id = $1 ORDER BY created_at',
      [runId]
    );
  return rows.map((row) => ({ name: row.name, args: row.arguments ?? {}, valid: row.valid }));
}

async function costOf(db: DataSource, runId: string): Promise<number> {
  const rows: { total: string | null }[] = await db.query(
    'SELECT sum(cost_micro_usd) AS total FROM agent_model_calls WHERE run_id = $1',
    [runId]
  );
  return Number(rows[0].total ?? 0) / 1_000_000;
}

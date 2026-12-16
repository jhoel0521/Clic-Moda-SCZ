import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  AgentRun,
  AgentRunsRepository,
  ModelCallRecord,
  StoredToolResult,
  ToolCallRecord,
} from '../../domain/agent-runs.repository.port.js';
import type { AgentOutcome, Finding } from '../../domain/agent-values.js';
import { startOfLaPazDay, startOfLaPazMonth } from '../../domain/la-paz-day.js';

interface RunRow {
  id: string;
  conversation_id: string;
  inbound_message_id: string;
  outcome: AgentOutcome;
  handoff_reason: string | null;
  tool_steps: number;
  model_calls: number;
  latency_ms: number;
  draft: string | null;
  findings: Finding[] | null;
  created_at: Date;
}

const COLUMNS = `id, conversation_id, inbound_message_id, outcome, handoff_reason, tool_steps, model_calls,
  latency_ms, draft, findings, created_at`;

const UPSERT_RUN = `
  INSERT INTO agent_runs (${COLUMNS})
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
  ON CONFLICT (id) DO UPDATE SET outcome = EXCLUDED.outcome, handoff_reason = EXCLUDED.handoff_reason,
    tool_steps = EXCLUDED.tool_steps, model_calls = EXCLUDED.model_calls,
    latency_ms = EXCLUDED.latency_ms, draft = EXCLUDED.draft, findings = EXCLUDED.findings`;

const INSERT_MODEL_CALL = `
  INSERT INTO agent_model_calls (id, run_id, request, response, input_tokens, cached_tokens,
    output_tokens, cost_micro_usd, latency_ms, error, created_at)
  VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8, $9, $10, $11)`;

const INSERT_TOOL_CALL = `
  INSERT INTO agent_tool_calls (id, run_id, conversation_id, name, arguments, valid, result, created_at)
  VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8)`;

const TOOL_RESULTS = `
  SELECT run_id, name, result FROM agent_tool_calls
  WHERE conversation_id = $1 AND valid ORDER BY created_at, id`;

// Un valor para una columna jsonb: nulo es NULL de SQL, no el JSON `null`.
const json = (value: unknown): string | null =>
  value === null || value === undefined ? null : JSON.stringify(value);

const toRun = (row: RunRow): AgentRun => ({
  ...{ id: row.id, conversationId: row.conversation_id, inboundMessageId: row.inbound_message_id },
  ...{ outcome: row.outcome, handoffReason: row.handoff_reason, toolSteps: row.tool_steps },
  ...{ modelCalls: row.model_calls, latencyMs: row.latency_ms, draft: row.draft },
  ...{ findings: row.findings, createdAt: row.created_at },
});

// Las corridas, llamadas y resultados del agente en Postgres (D1, D7). Ninguna fila lleva teléfono ni nombre.
@Injectable()
export class TypeOrmAgentRuns implements AgentRunsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async findRun(inboundMessageId: string): Promise<AgentRun | null> {
    const rows: RunRow[] = await this.dataSource.query(
      `SELECT ${COLUMNS} FROM agent_runs WHERE inbound_message_id = $1`,
      [inboundMessageId]
    );
    return rows[0] ? toRun(rows[0]) : null;
  }

  async saveRun(run: AgentRun): Promise<void> {
    await this.dataSource.query(UPSERT_RUN, [
      ...[run.id, run.conversationId, run.inboundMessageId, run.outcome, run.handoffReason],
      ...[run.toolSteps, run.modelCalls, run.latencyMs, run.draft, json(run.findings)],
      run.createdAt,
    ]);
  }

  async recordModelCall(call: ModelCallRecord): Promise<void> {
    await this.dataSource.query(INSERT_MODEL_CALL, [
      ...[call.id, call.runId, json(call.request), json(call.response)],
      ...[call.inputTokens, call.cachedTokens, call.outputTokens, call.costMicroUsd],
      ...[call.latencyMs, call.error, call.createdAt],
    ]);
  }

  async recordToolCall(call: ToolCallRecord): Promise<void> {
    await this.dataSource.query(INSERT_TOOL_CALL, [
      ...[call.id, call.runId, call.conversationId, call.name, json(call.arguments)],
      ...[call.valid, json(call.result), call.createdAt],
    ]);
  }

  async toolResults(conversationId: string): Promise<StoredToolResult[]> {
    const rows: { run_id: string; name: string; result: unknown }[] = await this.dataSource.query(
      TOOL_RESULTS,
      [conversationId]
    );
    return rows.map((row) => ({ runId: row.run_id, name: row.name, result: row.result }));
  }

  async runsToday(conversationId: string, now: Date): Promise<number> {
    const rows: { total: string }[] = await this.dataSource.query(
      `SELECT count(*) AS total FROM agent_runs WHERE conversation_id = $1 AND created_at >= $2`,
      [conversationId, startOfLaPazDay(now)]
    );
    return Number(rows[0]?.total ?? 0);
  }

  async modelCallsSince(from: Date): Promise<number> {
    const rows: { total: string }[] = await this.dataSource.query(
      `SELECT count(*) AS total FROM agent_model_calls WHERE created_at >= $1`,
      [from]
    );
    return Number(rows[0]?.total ?? 0);
  }

  async monthSpentMicroUsd(now: Date): Promise<number> {
    const rows: { total: string | null }[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(cost_micro_usd), 0) AS total FROM agent_model_calls WHERE created_at >= $1`,
      [startOfLaPazMonth(now)]
    );
    return Number(rows[0]?.total ?? 0);
  }
}

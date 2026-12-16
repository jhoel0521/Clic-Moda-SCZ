import type {
  AgentRun,
  AgentRunsRepository,
  ModelCallRecord,
  StoredToolResult,
  ToolCallRecord,
} from '../domain/agent-runs.repository.port.js';
import { startOfLaPazDay, startOfLaPazMonth } from '../domain/la-paz-day.js';

export class InMemoryAgentRuns implements AgentRunsRepository {
  readonly runs = new Map<string, AgentRun>();
  readonly modelCalls: ModelCallRecord[] = [];
  readonly toolCalls: ToolCallRecord[] = [];

  async findRun(inboundMessageId: string): Promise<AgentRun | null> {
    return [...this.runs.values()].find((run) => run.inboundMessageId === inboundMessageId) ?? null;
  }

  async saveRun(run: AgentRun): Promise<void> {
    this.runs.set(run.id, run);
  }

  async recordModelCall(call: ModelCallRecord): Promise<void> {
    this.modelCalls.push(call);
  }

  async recordToolCall(call: ToolCallRecord): Promise<void> {
    this.toolCalls.push(call);
  }

  async toolResults(conversationId: string): Promise<StoredToolResult[]> {
    return this.toolCalls
      .filter((call) => call.conversationId === conversationId && call.valid)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(({ runId, name, result }) => ({ runId, name, result }));
  }

  async runsToday(conversationId: string, now: Date): Promise<number> {
    const from = startOfLaPazDay(now).getTime();
    return [...this.runs.values()].filter(
      (run) => run.conversationId === conversationId && run.createdAt.getTime() >= from
    ).length;
  }

  async modelCallsSince(from: Date): Promise<number> {
    return this.modelCalls.filter((call) => call.createdAt.getTime() >= from.getTime()).length;
  }

  async monthSpentMicroUsd(now: Date): Promise<number> {
    const from = startOfLaPazMonth(now).getTime();
    return this.modelCalls
      .filter((call) => call.createdAt.getTime() >= from)
      .reduce((total, call) => total + call.costMicroUsd, 0);
  }
}

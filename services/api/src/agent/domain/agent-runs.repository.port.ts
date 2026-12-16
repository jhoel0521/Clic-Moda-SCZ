import type { AgentOutcome, Finding } from './agent-values.js';

// Una corrida del agente por mensaje de la clienta (D1).
export interface AgentRun {
  readonly id: string;
  readonly conversationId: string;
  readonly inboundMessageId: string;
  readonly outcome: AgentOutcome;
  readonly handoffReason: string | null;
  readonly toolSteps: number;
  readonly modelCalls: number;
  readonly latencyMs: number;
  // La respuesta propuesta, también la bloqueada; en `REPLY` y `DRAFT`, la que se guardó en el chat.
  readonly draft: string | null;
  readonly findings: readonly Finding[] | null;
  readonly createdAt: Date;
}

export interface ModelCallRecord {
  readonly id: string;
  readonly runId: string;
  // Lo que se mandó (sin la clave) y lo que volvió; nulos cuando la retención los vació.
  readonly request: unknown;
  readonly response: unknown;
  readonly inputTokens: number;
  readonly cachedTokens: number;
  readonly outputTokens: number;
  readonly costMicroUsd: number;
  readonly latencyMs: number;
  readonly error: string | null;
  readonly createdAt: Date;
}

export interface ToolCallRecord {
  readonly id: string;
  readonly runId: string;
  readonly conversationId: string;
  readonly name: string;
  readonly arguments: unknown;
  readonly valid: boolean;
  readonly result: unknown;
  readonly createdAt: Date;
}

// Un resultado válido de una herramienta con la corrida que lo dio: el libro de hechos separa «esta
// corrida» de las anteriores (D6).
export interface StoredToolResult {
  readonly runId: string;
  readonly name: string;
  readonly result: unknown;
}

export interface AgentRunsRepository {
  findRun(inboundMessageId: string): Promise<AgentRun | null>;
  // Inserta la corrida o, si ya existe con ese id, la actualiza.
  saveRun(run: AgentRun): Promise<void>;
  recordModelCall(call: ModelCallRecord): Promise<void>;
  recordToolCall(call: ToolCallRecord): Promise<void>;
  // Los resultados de las llamadas válidas del chat, de la más vieja a la más nueva.
  toolResults(conversationId: string): Promise<StoredToolResult[]>;
  // Las corridas del chat desde las 00:00 de America/La_Paz del día de `now`.
  runsToday(conversationId: string, now: Date): Promise<number>;
  // Las llamadas al modelo hechas desde `from`, de todos los chats.
  modelCallsSince(from: Date): Promise<number>;
  // Lo gastado en el mes de `now` en America/La_Paz, en millonésimas de dólar.
  monthSpentMicroUsd(now: Date): Promise<number>;
}

export const AGENT_RUNS = Symbol('AgentRunsRepository');

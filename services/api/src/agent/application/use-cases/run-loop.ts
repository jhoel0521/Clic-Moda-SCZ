import { randomUUID } from 'node:crypto';
import type { ClockPort } from '../../../shared/application/clock.port.js';
import type { AgentHandoffReason } from '../../domain/agent-values.js';
import type { ToolResult } from '../../domain/tool-results.js';
import type { AgentRunsRepository } from '../../domain/agent-runs.repository.port.js';
import type { AgentSettings } from '../ports/agent-settings.js';
import {
  ModelOffError,
  type LanguageModelPort,
  type ModelMessage,
  type ModelResponse,
  type ModelToolCall,
} from '../ports/language-model.port.js';
import type { ToolContext } from '../tools/agent-tool.js';
import type { ToolRegistry } from '../tools/tool-registry.js';

export interface LoopInput {
  readonly runId: string;
  readonly system: string;
  readonly messages: readonly ModelMessage[];
  readonly context: Omit<ToolContext, 'step'>;
}

// Cómo termina el bucle: con un texto para el validador, o con un motivo para pasar el caso a una persona.
export type LoopEnd =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'handoff'; readonly reason: AgentHandoffReason };

export interface LoopResult {
  readonly end: LoopEnd;
  readonly toolSteps: number;
  readonly modelCalls: number;
  // Lo que dieron las herramientas en esta corrida, para el libro de hechos.
  readonly runResults: readonly ToolResult[];
}

export interface LoopDeps {
  readonly model: LanguageModelPort;
  readonly tools: ToolRegistry;
  readonly runs: AgentRunsRepository;
  readonly clock: ClockPort;
  readonly settings: AgentSettings;
}

interface State {
  messages: ModelMessage[];
  toolSteps: number;
  modelCalls: number;
  runResults: ToolResult[];
  readonly startedAt: number;
}

const MINUTE_MS = 60_000;
const handoff = (reason: AgentHandoffReason): LoopEnd => ({ kind: 'handoff', reason });
const clip = (text: string): string => text.slice(0, 64);

// Las millonésimas de dólar de una llamada: los tokens por el precio por millón son millonésimas (D7).
export function costMicroUsd(usage: ModelResponse['usage'], prices: AgentSettings): number {
  const fresh = Math.max(usage.inputTokens - usage.cachedTokens, 0);
  const cost =
    fresh * prices.priceInputPerM +
    usage.cachedTokens * prices.priceCachedPerM +
    usage.outputTokens * prices.priceOutputPerM;
  return Math.round(cost);
}

// El bucle de la corrida (D3, paso 3): llama al modelo, ejecuta lo que pide, y corta por iteraciones, tiempo,
// llamadas por minuto o error del modelo. Ninguna transacción queda abierta mientras espera al modelo.
export class RunLoop {
  constructor(private readonly deps: LoopDeps) {}

  async run(input: LoopInput): Promise<LoopResult> {
    const state: State = {
      ...{ messages: [...input.messages], toolSteps: 0, modelCalls: 0, runResults: [] },
      startedAt: this.deps.clock.now().getTime(),
    };
    const end = await this.loop(input, state);
    const { toolSteps, modelCalls, runResults } = state;
    return { end, toolSteps, modelCalls, runResults };
  }

  private async loop(input: LoopInput, state: State): Promise<LoopEnd> {
    for (;;) {
      const blocked = await this.gate(state);
      if (blocked) return blocked;
      const answer = await this.callModel(input, state);
      if ('kind' in answer) return answer;
      const done = await this.handle(answer, input, state);
      if (done) return done;
    }
  }

  // Antes de cada llamada: el tope de tiempo de toda la corrida y el de llamadas por minuto.
  private async gate(state: State): Promise<LoopEnd | null> {
    const { settings, clock, runs } = this.deps;
    const now = clock.now();
    if (now.getTime() - state.startedAt >= settings.responseBudgetMs)
      return handoff('MODEL_FAILED');
    const recent = await runs.modelCallsSince(new Date(now.getTime() - MINUTE_MS));
    return recent >= settings.modelCallsPerMinute ? handoff('RATE_LIMIT') : null;
  }

  private remainingMs(state: State): number {
    const spent = this.deps.clock.now().getTime() - state.startedAt;
    return Math.min(this.deps.settings.modelTimeoutMs, this.deps.settings.responseBudgetMs - spent);
  }

  private async callModel(input: LoopInput, state: State): Promise<ModelResponse | LoopEnd> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(this.remainingMs(state), 1));
    const started = this.deps.clock.now();
    const request = {
      system: input.system,
      messages: state.messages,
      tools: this.deps.tools.specs(),
    };
    state.modelCalls += 1;
    try {
      const response = await this.deps.model.complete(request, controller.signal);
      await this.recordCall(input, request, { started, response });
      return response;
    } catch (error) {
      if (error instanceof ModelOffError) return handoff('MODEL_OFF');
      await this.recordCall(input, request, { started, error });
      return handoff('MODEL_FAILED');
    } finally {
      clearTimeout(timer);
    }
  }

  private async recordCall(
    input: LoopInput,
    request: {
      system: string;
      messages: readonly ModelMessage[];
      tools: readonly { name: string }[];
    },
    outcome: { started: Date; response?: ModelResponse; error?: unknown }
  ): Promise<void> {
    const createdAt = this.deps.clock.now();
    const usage = outcome.response?.usage ?? { inputTokens: 0, cachedTokens: 0, outputTokens: 0 };
    await this.deps.runs.recordModelCall({
      ...{ id: randomUUID(), runId: input.runId, createdAt, ...usage },
      ...{ request: { ...request, tools: request.tools.map((tool) => tool.name) } },
      ...{ response: outcome.response ? responseBody(outcome.response) : null },
      ...{ error: outcome.error ? errorName(outcome.error) : null },
      ...{ costMicroUsd: costMicroUsd(usage, this.deps.settings) },
      latencyMs: createdAt.getTime() - outcome.started.getTime(),
    });
  }

  // Lo que el modelo respondió: un texto termina; las llamadas a herramientas se ejecutan en orden.
  private async handle(
    response: ModelResponse,
    input: LoopInput,
    state: State
  ): Promise<LoopEnd | null> {
    if (response.toolCalls.length === 0) {
      const text = response.text?.trim() ?? '';
      return text === '' ? handoff('MODEL_FAILED') : { kind: 'text', text };
    }
    state.messages.push({
      role: 'assistant',
      content: response.text,
      toolCalls: response.toolCalls,
    });
    for (const call of response.toolCalls) {
      const end = await this.executeTool(call, input, state);
      if (end) return end;
    }
    return null;
  }

  // Antes de ejecutar cuenta el paso: pasado el tope no ejecuta (D3).
  private async executeTool(
    call: ModelToolCall,
    input: LoopInput,
    state: State
  ): Promise<LoopEnd | null> {
    if (state.toolSteps >= this.deps.settings.maxToolSteps) return handoff('STEP_LIMIT');
    state.toolSteps += 1;
    const context = { ...input.context, step: state.toolSteps };
    const outcome = await this.safely(() =>
      this.deps.tools.run(call.name, call.arguments, context)
    );
    if (!outcome || outcome.kind === 'invalid') {
      await this.recordTool(input, call, { valid: false, args: call.arguments, result: null });
      return handoff(outcome ? 'INVALID_TOOL_ARGS' : 'MODEL_FAILED');
    }
    const result = 'result' in outcome ? (outcome.result ?? null) : null;
    await this.recordTool(input, call, { valid: true, args: outcome.args, result });
    if (outcome.kind === 'stop') return handoff(outcome.reason);
    state.runResults.push({ name: call.name, result });
    state.messages.push({ role: 'tool', content: JSON.stringify(result), toolCallId: call.id });
    return null;
  }

  private async safely<T>(run: () => Promise<T>): Promise<T | null> {
    try {
      return await run();
    } catch {
      return null;
    }
  }

  private async recordTool(
    input: LoopInput,
    call: ModelToolCall,
    outcome: { valid: boolean; args: unknown; result: unknown }
  ): Promise<void> {
    await this.deps.runs.recordToolCall({
      ...{ id: randomUUID(), runId: input.runId, conversationId: input.context.conversationId },
      ...{ name: call.name.slice(0, 32), arguments: outcome.args, valid: outcome.valid },
      ...{ result: outcome.result, createdAt: this.deps.clock.now() },
    });
  }
}

const errorName = (error: unknown): string => clip(error instanceof Error ? error.name : 'ERROR');
const responseBody = (response: ModelResponse) => ({
  ...{ text: response.text, toolCalls: response.toolCalls },
  finishReason: response.finishReason,
});

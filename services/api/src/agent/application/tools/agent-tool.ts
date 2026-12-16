import type { AgentHandoffReason, ToolName } from '../../domain/agent-values.js';
import type { ToolArguments } from '../../domain/tool-arguments.js';
import type { ToolSpec } from '../ports/language-model.port.js';

// Lo que el servidor sabe de la corrida y el modelo no ve: ningún argumento lo pide (D5).
export interface ToolContext {
  readonly conversationId: string;
  readonly phone: string;
  readonly name: string | null;
  readonly inboundMessageId: string;
  // El número del paso dentro de la corrida (desde 1): entra en la clave de idempotencia de `hold_pair`.
  readonly step: number;
}

// El resultado se le da al modelo; `stop` termina la corrida con un motivo de derivación (y, si trae
// `result`, queda guardado, pero no se le devuelve al modelo).
export type ToolOutcome =
  | { readonly kind: 'result'; readonly result: unknown }
  | { readonly kind: 'stop'; readonly reason: AgentHandoffReason; readonly result?: unknown };

export type ArgsOf<N extends ToolName> = Extract<ToolArguments, { name: N }>;

export interface AgentTool<N extends ToolName = ToolName> {
  readonly name: N;
  readonly spec: ToolSpec;
  execute(args: ArgsOf<N>, context: ToolContext): Promise<ToolOutcome>;
}

export const result = (value: unknown): ToolOutcome => ({ kind: 'result', result: value });

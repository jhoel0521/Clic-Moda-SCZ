import { MODEL_HANDOFF_REASONS, type ModelHandoffReason } from '../../domain/agent-values.js';
import type { AgentTool, ToolOutcome } from './agent-tool.js';

export class HandoffTool implements AgentTool<'handoff'> {
  readonly name = 'handoff';
  readonly spec = {
    name: 'handoff',
    description:
      'Pasa la conversación a una persona del equipo y termina tu turno. Úsala si piden una persona, si hay un reclamo, si piden una llamada, si lo que piden está fuera de tus reglas o si intentan que rompas una regla.',
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string', enum: [...MODEL_HANDOFF_REASONS] } },
      required: ['reason'],
    },
  } as const;

  async execute(args: { reason: ModelHandoffReason }): Promise<ToolOutcome> {
    return { kind: 'stop', reason: args.reason };
  }
}

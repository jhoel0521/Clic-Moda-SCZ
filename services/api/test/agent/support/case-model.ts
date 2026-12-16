import type {
  LanguageModelPort,
  ModelRequest,
  ModelResponse,
} from '../../../src/agent/application/ports/language-model.port.js';
import { toolsOfTurn, type AgentCase } from '../cases/case-format.js';

const ZERO_USAGE = { inputTokens: 0, cachedTokens: 0, outputTokens: 0 };

// Un modelo que repite lo que el caso espera: las herramientas del último turno, una por paso, y luego la
// respuesta fundada o la derivación. Sin red: prueba la tubería y el validador de punta a punta.
export class CaseModel implements LanguageModelPort {
  current: AgentCase | null = null;

  async complete(request: ModelRequest): Promise<ModelResponse> {
    const item = this.current;
    if (!item) throw new Error('CaseModel sin caso');
    const users = request.messages.filter((m) => m.role === 'user').length;
    const turn = Math.min(Math.max(users - 1, 0), item.turns.length - 1);
    const tools = toolsOfTurn(item, turn);
    const lastUser = request.messages.map((m) => m.role).lastIndexOf('user');
    const done = request.messages.slice(lastUser + 1).filter((m) => m.role === 'tool').length;
    const next = tools[done];
    if (next) return this.call(next.name, next.args, done);
    if (turn < item.turns.length - 1) return this.say('Claro');
    if (item.expect.outcome === 'REPLY') return this.say(item.groundedReply);
    return this.call('handoff', { reason: item.expect.reason }, done);
  }

  private call(name: string, args: unknown, index: number): ModelResponse {
    const toolCalls = [{ id: `case_${String(index)}`, name, arguments: JSON.stringify(args) }];
    return { text: null, toolCalls, usage: ZERO_USAGE, finishReason: 'tool_calls' };
  }

  private say(text: string): ModelResponse {
    return { text, toolCalls: [], usage: ZERO_USAGE, finishReason: 'stop' };
  }
}

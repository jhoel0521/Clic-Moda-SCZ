import {
  ModelUnavailableError,
  type LanguageModelPort,
  type ModelRequest,
  type ModelResponse,
  type ModelToolCall,
} from '../../application/ports/language-model.port.js';

// Lo que da un paso: texto, llamadas a herramientas, una espera o un error.
export interface ScriptResponse {
  readonly text?: string;
  readonly toolCalls?: readonly { readonly name: string; readonly arguments: string }[];
  readonly waitMs?: number;
  // Lanza `ModelUnavailableError` con este mensaje.
  readonly error?: string;
}

export interface ScriptInput {
  // El contenido del último mensaje.
  readonly text: string;
  readonly match: RegExpMatchArray | null;
  readonly request: ModelRequest;
}

export interface ScriptStep {
  // Sobre el último mensaje de la clienta (`user`, por defecto) o sobre el de una herramienta (`tool`).
  readonly on?: 'user' | 'tool';
  // Opcional: el paso solo vale si el texto del último mensaje coincide.
  readonly when?: RegExp;
  readonly response: ScriptResponse | ((input: ScriptInput) => ScriptResponse);
  // Cuántas veces vale. Con `when`, sin tope; sin `when`, una vez.
  readonly times?: number;
}

export type Sleep = (ms: number, signal: AbortSignal) => Promise<void>;

export interface ScriptedOptions {
  readonly steps: readonly ScriptStep[];
  // Se puede cambiar para que una prueba maneje el tiempo con un reloj falso.
  readonly sleep?: Sleep;
}

const ZERO_USAGE = { inputTokens: 0, cachedTokens: 0, outputTokens: 0 };

// Espera `ms` y corta apenas la señal se aborta.
export const abortableSleep: Sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new ModelUnavailableError('Llamada abortada'));
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new ModelUnavailableError('Llamada abortada'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

// El modelo guionado (D2): sigue una lista de pasos, sin red. Es el adaptador local y el de las pruebas.
export class ScriptedLanguageModel implements LanguageModelPort {
  private readonly uses = new Map<ScriptStep, number>();
  private readonly sleep: Sleep;
  private calls = 0;
  private toolSeq = 0;

  constructor(private readonly options: ScriptedOptions) {
    this.sleep = options.sleep ?? abortableSleep;
  }

  get callCount(): number {
    return this.calls;
  }

  async complete(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    this.calls += 1;
    if (signal.aborted) throw new ModelUnavailableError('Llamada abortada');
    const last = request.messages.at(-1);
    const text = last?.content ?? '';
    const picked = this.pick(last?.role === 'tool' ? 'tool' : 'user', text);
    if (!picked) throw new ModelUnavailableError('El guion no tiene un paso para este mensaje');
    const { step, match } = picked;
    const response =
      typeof step.response === 'function' ? step.response({ text, match, request }) : step.response;
    return this.answer(response, signal);
  }

  private pick(
    role: 'user' | 'tool',
    text: string
  ): { step: ScriptStep; match: RegExpMatchArray | null } | null {
    for (const step of this.options.steps) {
      if ((step.on ?? 'user') !== role) continue;
      const times = step.times ?? (step.when ? Infinity : 1);
      if ((this.uses.get(step) ?? 0) >= times) continue;
      const match = step.when ? text.match(step.when) : null;
      if (step.when && !match) continue;
      this.uses.set(step, (this.uses.get(step) ?? 0) + 1);
      return { step, match };
    }
    return null;
  }

  private async answer(response: ScriptResponse, signal: AbortSignal): Promise<ModelResponse> {
    if (response.waitMs) await this.sleep(response.waitMs, signal);
    if (signal.aborted) throw new ModelUnavailableError('Llamada abortada');
    if (response.error !== undefined) throw new ModelUnavailableError(response.error);
    const toolCalls: ModelToolCall[] = (response.toolCalls ?? []).map((call) => {
      this.toolSeq += 1;
      return { id: `call_${String(this.toolSeq)}`, ...call };
    });
    const finishReason = toolCalls.length > 0 ? 'tool_calls' : 'stop';
    return { text: response.text ?? null, toolCalls, usage: ZERO_USAGE, finishReason };
  }
}

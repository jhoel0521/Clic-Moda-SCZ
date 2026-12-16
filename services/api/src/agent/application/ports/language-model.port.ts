// El puerto del modelo de lenguaje (D2). La aplicación solo conoce este contrato; el proveedor entra por un
// adaptador. `application` importa solo `@nestjs/common`: aquí no hay nada del proveedor.

export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  // JSON Schema de los argumentos.
  readonly parameters: Readonly<Record<string, unknown>>;
}

// `arguments` es un texto, como lo da el proveedor: puede no ser JSON.
export interface ModelToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: string;
}

export interface ModelMessage {
  readonly role: 'user' | 'assistant' | 'tool';
  readonly content: string | null;
  readonly toolCalls?: readonly ModelToolCall[];
  readonly toolCallId?: string;
}

export interface ModelRequest {
  readonly system: string;
  readonly messages: readonly ModelMessage[];
  readonly tools: readonly ToolSpec[];
}

export interface ModelUsage {
  readonly inputTokens: number;
  readonly cachedTokens: number;
  readonly outputTokens: number;
}

export interface ModelResponse {
  readonly text: string | null;
  readonly toolCalls: readonly ModelToolCall[];
  readonly usage: ModelUsage;
  readonly finishReason: string;
}

// Un fallo de red, un estado que no es 200, un cuerpo ilegible o la señal abortada.
export class ModelUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelUnavailableError';
  }
}

// El agente está apagado (`AGENT_MODEL=off`): no hay modelo al que llamar.
export class ModelOffError extends Error {
  constructor() {
    super('El modelo del agente está apagado');
    this.name = 'ModelOffError';
  }
}

export interface LanguageModelPort {
  complete(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse>;
}

export const LANGUAGE_MODEL = Symbol('LanguageModelPort');

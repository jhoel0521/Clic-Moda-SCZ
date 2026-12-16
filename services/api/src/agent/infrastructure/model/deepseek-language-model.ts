import {
  ModelUnavailableError,
  type LanguageModelPort,
  type ModelMessage,
  type ModelRequest,
  type ModelResponse,
  type ModelToolCall,
} from '../../application/ports/language-model.port.js';

export interface DeepSeekOptions {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
  // Para pruebas: otra implementación de `fetch`.
  readonly fetchFn?: typeof fetch;
}

const MAX_TOKENS = 600;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): number => (typeof value === 'number' && value >= 0 ? value : 0);

function messageBody(message: ModelMessage): Json {
  if (message.role === 'tool') {
    return { role: 'tool', tool_call_id: message.toolCallId ?? '', content: message.content ?? '' };
  }
  if (message.role === 'assistant' && message.toolCalls?.length) {
    const calls = message.toolCalls.map((call) => ({
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: call.arguments },
    }));
    return { role: 'assistant', content: message.content, tool_calls: calls };
  }
  return { role: message.role, content: message.content ?? '' };
}

// El cuerpo que se manda a `/chat/completions` (D2). Sin la clave: va solo en la cabecera.
export function deepSeekBody(request: ModelRequest, model: string): Json {
  const tools = request.tools.map((tool) => ({
    type: 'function',
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }));
  return {
    model,
    messages: [{ role: 'system', content: request.system }, ...request.messages.map(messageBody)],
    ...(tools.length > 0 ? { tools, tool_choice: 'auto' } : {}),
    ...{ thinking: { type: 'disabled' }, max_tokens: MAX_TOKENS, stream: false },
  };
}

function toolCallOf(raw: unknown): ModelToolCall | null {
  const call = isRecord(raw) ? raw : null;
  const fn = call && isRecord(call.function) ? call.function : null;
  if (!call || !fn || typeof fn.name !== 'string') return null;
  const args = typeof fn.arguments === 'string' ? fn.arguments : '';
  return { id: typeof call.id === 'string' ? call.id : '', name: fn.name, arguments: args };
}

// Lee la respuesta del proveedor; un cuerpo que no tiene la forma esperada es `ModelUnavailableError`.
export function readDeepSeekResponse(body: unknown): ModelResponse {
  const choices = isRecord(body) ? body.choices : null;
  const choice = Array.isArray(choices) && isRecord(choices[0]) ? choices[0] : null;
  const message = choice && isRecord(choice.message) ? choice.message : null;
  if (!choice || !message) throw new ModelUnavailableError('La respuesta no trae choices');
  const content =
    typeof message.content === 'string' && message.content !== '' ? message.content : null;
  const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const toolCalls = rawCalls.flatMap((raw) => toolCallOf(raw) ?? []);
  const usage = isRecord((body as Json).usage) ? ((body as Json).usage as Json) : {};
  const details = isRecord(usage.prompt_tokens_details) ? usage.prompt_tokens_details : {};
  return {
    text: content,
    toolCalls,
    usage: {
      inputTokens: num(usage.prompt_tokens),
      cachedTokens: num(usage.prompt_cache_hit_tokens ?? details.prompt_cache_hit_tokens),
      outputTokens: num(usage.completion_tokens),
    },
    finishReason: typeof choice.finish_reason === 'string' ? choice.finish_reason : 'stop',
  };
}

// El modelo real (D2): `POST {baseUrl}/chat/completions`, formato de OpenAI, razonamiento apagado y sin modo
// estricto (el servidor valida los argumentos). Todo fallo sale como `ModelUnavailableError`.
export class DeepSeekLanguageModel implements LanguageModelPort {
  constructor(private readonly options: DeepSeekOptions) {}

  async complete(request: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    const fetchFn = this.options.fetchFn ?? fetch;
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify(deepSeekBody(request, this.options.model)),
        signal,
      });
    } catch {
      throw new ModelUnavailableError(signal.aborted ? 'Llamada abortada' : 'Fallo de red');
    }
    if (response.status !== 200) {
      throw new ModelUnavailableError(`El proveedor respondió ${String(response.status)}`);
    }
    return readDeepSeekResponse(await this.json(response, signal));
  }

  private async json(response: Response, signal: AbortSignal): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      throw new ModelUnavailableError(signal.aborted ? 'Llamada abortada' : 'Cuerpo ilegible');
    }
  }
}

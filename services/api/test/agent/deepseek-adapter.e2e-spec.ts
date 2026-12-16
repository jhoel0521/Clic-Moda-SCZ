import { ModelUnavailableError } from '../../src/agent/application/ports/language-model.port.js';
import { DeepSeekLanguageModel } from '../../src/agent/infrastructure/model/deepseek-language-model.js';
import {
  languageModelContract,
  type ModelHarness,
} from '../../src/agent/testing/language-model.contract.js';
import { FakeDeepSeekServer, type FakeReply } from './support/fake-deepseek-server.js';

const API_KEY = 'sk-clave-secreta-de-prueba';

async function startHarness(): Promise<{
  server: FakeDeepSeekServer;
  model: DeepSeekLanguageModel;
}> {
  const server = new FakeDeepSeekServer();
  const baseUrl = await server.start();
  return {
    server,
    model: new DeepSeekLanguageModel({ apiKey: API_KEY, baseUrl, model: 'deepseek-flash' }),
  };
}

async function deepSeekHarness(): Promise<ModelHarness> {
  const { server, model } = await startHarness();
  const give = (reply: FakeReply): void => server.reply(reply);
  return {
    model,
    giveText: (text) => give({ kind: 'text', text }),
    giveToolCall: (name, args) => give({ kind: 'toolCalls', calls: [{ name, arguments: args }] }),
    giveError: () => give({ kind: 'status', status: 500 }),
    giveHang: () => give({ kind: 'wait', ms: 60_000 }),
    close: () => server.stop(),
  };
}

languageModelContract('DeepSeek con servidor falso', deepSeekHarness);

const request = {
  system: 'Reglas del agente',
  messages: [
    { role: 'user' as const, content: 'busco botas' },
    {
      role: 'assistant' as const,
      content: null,
      toolCalls: [{ id: 'call_1', name: 'search_models', arguments: '{"query":"bota"}' }],
    },
    { role: 'tool' as const, content: '{"items":[]}', toolCallId: 'call_1' },
  ],
  tools: [{ name: 'search_models', description: 'Busca', parameters: { type: 'object' } }],
};

// Manda la petición de prueba contra un servidor falso que responde `reply`.
async function roundTrip(reply: FakeReply) {
  const { server, model } = await startHarness();
  server.reply(reply);
  try {
    const response = await model.complete(request, new AbortController().signal);
    return { server, response };
  } finally {
    await server.stop();
  }
}

function shapeCases(): void {
  // SA «DeepSeek request shape»
  it('manda el cuerpo y las cabeceras que pide la documentación', async () => {
    const { server } = await roundTrip({ kind: 'text', text: 'ok' });

    const [sent] = server.requests;
    expect(sent.path).toBe('/chat/completions');
    expect(sent.headers.authorization).toBe(`Bearer ${API_KEY}`);
    expect(sent.body).toMatchObject({
      ...{ model: 'deepseek-flash', tool_choice: 'auto', thinking: { type: 'disabled' } },
      ...{ max_tokens: 600, stream: false },
    });
  });
}

function messageCases(): void {
  it('el sistema va primero, la herramienta con su tool_call_id y las tools como function', async () => {
    const { server } = await roundTrip({ kind: 'text', text: 'ok' });

    const body = server.requests[0].body as {
      messages: Record<string, unknown>[];
      tools: unknown[];
    };
    expect(body.messages[0]).toEqual({ role: 'system', content: 'Reglas del agente' });
    expect(body.messages[2]).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call_1' }] });
    expect(body.messages[3]).toEqual({
      role: 'tool',
      tool_call_id: 'call_1',
      content: '{"items":[]}',
    });
    expect(body.tools[0]).toMatchObject({ type: 'function', function: { name: 'search_models' } });
  });

  it('la clave no aparece en el cuerpo', async () => {
    const { server } = await roundTrip({ kind: 'text', text: 'ok' });

    expect(server.requests[0].raw).not.toContain(API_KEY);
  });
}

function responseCases(): void {
  it('usage con prompt_cache_hit_tokens da cachedTokens', async () => {
    const usage = { prompt_tokens: 100, completion_tokens: 7, prompt_cache_hit_tokens: 60 };

    const { response } = await roundTrip({ kind: 'text', text: 'ok', usage });

    expect(response.usage).toEqual({ inputTokens: 100, cachedTokens: 60, outputTokens: 7 });
    expect(response.finishReason).toBe('stop');
  });

  it('un cuerpo roto lanza ModelUnavailableError', async () => {
    await expect(roundTrip({ kind: 'broken' })).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it('un servidor caído lanza ModelUnavailableError', async () => {
    const { server, model } = await startHarness();
    await server.stop();

    await expect(model.complete(request, new AbortController().signal)).rejects.toBeInstanceOf(
      ModelUnavailableError
    );
  });
}

describe('adaptador de DeepSeek: forma de la petición', shapeCases);
describe('adaptador de DeepSeek: mensajes', messageCases);
describe('adaptador de DeepSeek: respuesta', responseCases);

import {
  ModelOffError,
  ModelUnavailableError,
  type ModelMessage,
  type ModelRequest,
} from '../application/ports/language-model.port.js';
import { DEFAULT_SCRIPT } from '../infrastructure/model/default-script.js';
import { OffLanguageModel } from '../infrastructure/model/off-language-model.js';
import {
  ScriptedLanguageModel,
  type ScriptStep,
} from '../infrastructure/model/scripted-language-model.js';
import { languageModelContract, type ModelHarness } from './language-model.contract.js';

async function scriptedHarness(): Promise<ModelHarness> {
  const steps: ScriptStep[] = [];
  const push = (response: ScriptStep['response']): void => {
    steps.push({ response, times: 1 });
  };
  return {
    model: new ScriptedLanguageModel({ steps }),
    giveText: (text) => push({ text }),
    giveToolCall: (name, args) => push({ toolCalls: [{ name, arguments: args }] }),
    giveError: () => push({ error: 'caído' }),
    giveHang: () => push({ waitMs: 60_000 }),
    close: async () => {},
  };
}

languageModelContract('guionado', scriptedHarness);

const request = (...messages: ModelMessage[]): ModelRequest => ({
  system: 'sistema',
  messages,
  tools: [],
});
const user = (content: string): ModelMessage => ({ role: 'user', content });
const tool = (content: string): ModelMessage => ({ role: 'tool', content, toolCallId: 'call_1' });
const signal = (): AbortSignal => new AbortController().signal;

function matchCases(): void {
  it('toma el primer paso cuyo `when` coincide', async () => {
    const model = new ScriptedLanguageModel({
      steps: [
        { when: /precio/i, response: { text: 'uno' } },
        { when: /hola/i, response: { text: 'dos' } },
      ],
    });

    const response = await model.complete(request(user('Hola')), signal());

    expect(response.text).toBe('dos');
    expect(model.callCount).toBe(1);
  });

  it('los pasos sin `when` se consumen en orden y se acaban', async () => {
    const model = new ScriptedLanguageModel({
      steps: [{ response: { text: 'a' } }, { response: { text: 'b' } }],
    });

    const texts = [(await model.complete(request(user('x')), signal())).text];
    texts.push((await model.complete(request(user('x')), signal())).text);

    expect(texts).toEqual(['a', 'b']);
    await expect(model.complete(request(user('x')), signal())).rejects.toBeInstanceOf(
      ModelUnavailableError
    );
  });
}

function repeatCases(): void {
  it('`times: Infinity` repite el paso, también sobre el resultado de una herramienta', async () => {
    const model = new ScriptedLanguageModel({
      steps: [
        {
          on: 'tool',
          response: { toolCalls: [{ name: 'search_models', arguments: '{}' }] },
          times: Infinity,
        },
      ],
    });

    for (let i = 0; i < 8; i += 1) {
      const response = await model.complete(request(user('x'), tool('{}')), signal());
      expect(response.finishReason).toBe('tool_calls');
    }
  });
}

function functionCases(): void {
  it('una función de respuesta recibe el texto y la coincidencia', async () => {
    const model = new ScriptedLanguageModel({
      steps: [
        { when: /pedido (\w+)/, response: ({ match }) => ({ text: `visto ${match?.[1] ?? ''}` }) },
      ],
    });

    const response = await model.complete(request(user('pedido a1')), signal());

    expect(response.text).toBe('visto a1');
  });
}

function abortCases(): void {
  it('una señal ya abortada lanza antes de responder', async () => {
    const model = new ScriptedLanguageModel({ steps: [{ response: { text: 'a' } }] });
    const controller = new AbortController();
    controller.abort();

    await expect(model.complete(request(user('x')), controller.signal)).rejects.toBeInstanceOf(
      ModelUnavailableError
    );
  });

  it('la espera usa la función `sleep` que se le da', async () => {
    const waited: number[] = [];
    const model = new ScriptedLanguageModel({
      steps: [{ response: { text: 'a', waitMs: 2000 } }],
      sleep: async (ms) => {
        waited.push(ms);
      },
    });

    await model.complete(request(user('x')), signal());

    expect(waited).toEqual([2000]);
  });
}

describe('ScriptedLanguageModel: pasos', matchCases);
describe('ScriptedLanguageModel: repetición', repeatCases);
describe('ScriptedLanguageModel: respuestas', functionCases);
describe('ScriptedLanguageModel: espera', abortCases);

const defaultModel = (): ScriptedLanguageModel =>
  new ScriptedLanguageModel({ steps: DEFAULT_SCRIPT });

function defaultCases(): void {
  it('saluda', async () => {
    const response = await defaultModel().complete(request(user('Hola, buenas')), signal());

    expect(response.text).toContain('Hola');
  });

  it('«pedido A-0001» busca el pedido y después responde con su estado', async () => {
    const model = defaultModel();
    const first = await model.complete(request(user('¿Cómo va mi pedido A-0001?')), signal());
    expect(first.toolCalls[0]).toMatchObject({
      name: 'find_order',
      arguments: '{"code":"A-0001"}',
    });

    const result = JSON.stringify({ found: true, code: 'A-0001', status: 'RESERVED', lines: [] });
    const second = await model.complete(request(user('pedido A-0001'), tool(result)), signal());

    expect(second.text).toBe('Tu pedido A-0001 está apartado.');
  });
}

function defaultToolCases(): void {
  it('«carrito» lee el carrito', async () => {
    const response = await defaultModel().complete(request(user('mi carrito K7M2Q9XA')), signal());

    expect(response.toolCalls[0]).toMatchObject({ name: 'read_cart' });
  });

  it('el resto pasa a una persona', async () => {
    const response = await defaultModel().complete(request(user('quiero reclamar')), signal());

    expect(response.toolCalls[0]).toMatchObject({ name: 'handoff' });
  });
}

describe('guion por defecto: saludo y pedido', defaultCases);
describe('guion por defecto: carrito y derivación', defaultToolCases);

describe('OffLanguageModel', () => {
  it('toda llamada lanza ModelOffError', async () => {
    await expect(new OffLanguageModel().complete()).rejects.toBeInstanceOf(ModelOffError);
  });
});

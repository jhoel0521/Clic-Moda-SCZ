import type { LanguageModelPort, ModelRequest } from '../application/ports/language-model.port.js';
import { ModelUnavailableError } from '../application/ports/language-model.port.js';

// Lo que cada adaptador necesita para que una prueba le diga qué responder.
export interface ModelHarness {
  readonly model: LanguageModelPort;
  giveText(text: string): void;
  giveToolCall(name: string, args: string): void;
  giveError(): void;
  // La respuesta tarda mucho: solo la señal puede cortarla.
  giveHang(): void;
  close(): Promise<void>;
}
export type ModelHarnessFactory = () => Promise<ModelHarness>;

const REQUEST: ModelRequest = {
  system: 'Eres el asistente.',
  messages: [{ role: 'user', content: 'hola' }],
  tools: [{ name: 'find_order', description: 'Busca un pedido', parameters: { type: 'object' } }],
};

async function withHarness(make: ModelHarnessFactory, run: (h: ModelHarness) => Promise<void>) {
  const harness = await make();
  try {
    await run(harness);
  } finally {
    await harness.close();
  }
}

function answerCases(make: ModelHarnessFactory): void {
  it('responde texto', () =>
    withHarness(make, async (harness) => {
      harness.giveText('Hola, ¿en qué te ayudo?');

      const response = await harness.model.complete(REQUEST, new AbortController().signal);

      expect(response.text).toBe('Hola, ¿en qué te ayudo?');
      expect(response.toolCalls).toEqual([]);
    }));

  it('pide una herramienta con los argumentos como texto', () =>
    withHarness(make, async (harness) => {
      harness.giveToolCall('find_order', '{"code":"A-0001"}');

      const response = await harness.model.complete(REQUEST, new AbortController().signal);

      expect(response.toolCalls).toHaveLength(1);
      expect(response.toolCalls[0]).toMatchObject({
        name: 'find_order',
        arguments: '{"code":"A-0001"}',
      });
      expect(response.toolCalls[0].id).not.toBe('');
    }));
}

function failureCases(make: ModelHarnessFactory): void {
  it('un error del proveedor lanza ModelUnavailableError', () =>
    withHarness(make, async (harness) => {
      harness.giveError();

      await expect(
        harness.model.complete(REQUEST, new AbortController().signal)
      ).rejects.toBeInstanceOf(ModelUnavailableError);
    }));

  it('la señal abortada corta la espera', () =>
    withHarness(make, async (harness) => {
      harness.giveHang();
      const controller = new AbortController();
      const started = Date.now();

      const pending = harness.model.complete(REQUEST, controller.signal);
      setTimeout(() => controller.abort(), 30);

      await expect(pending).rejects.toBeInstanceOf(ModelUnavailableError);
      expect(Date.now() - started).toBeLessThan(5000);
    }));
}

export function languageModelContract(label: string, make: ModelHarnessFactory): void {
  describe(`LanguageModelPort (${label}): respuestas`, () => answerCases(make));
  describe(`LanguageModelPort (${label}): fallos`, () => failureCases(make));
}

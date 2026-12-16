import { randomUUID } from 'node:crypto';
import type { AgentSettings } from '../application/ports/agent-settings.js';
import { ToolRegistry } from '../application/tools/tool-registry.js';
import type { AgentDecision } from '../application/use-cases/agent-decision.js';
import { RespondToMessageUseCase } from '../application/use-cases/respond-to-message.use-case.js';
import {
  ScriptedLanguageModel,
  type ScriptResponse,
  type ScriptStep,
  type Sleep,
} from '../infrastructure/model/scripted-language-model.js';
import { FakeClock } from '../../shared/testing/fake-clock.js';
import { OWNER } from './agent-catalog-data.js';
import { InMemoryAgentRuns } from './in-memory-agent-runs.js';
import { InMemoryAgentTexts } from './in-memory-agent-texts.js';
import { FakeConversationHistory } from './fake-conversation-history.js';
import { FixtureCatalogLookup, FixtureOrderLookup } from './fixture-tools.js';

// Los valores por defecto de las pruebas: los mismos que las variables de entorno.
export const TEST_SETTINGS: AgentSettings = {
  ...{ model: 'scripted', mode: 'autonomous', modelTimeoutMs: 8000, responseBudgetMs: 20_000 },
  ...{ maxToolSteps: 6, dailyMessagesPerChat: 40, modelCallsPerMinute: 30 },
  ...{ monthlyBudgetUsd: 10, budgetAlertPercent: 80 },
  ...{ priceInputPerM: 0.3, priceCachedPerM: 0.006, priceOutputPerM: 1.2 },
};

export interface WorldOptions {
  readonly steps?: readonly ScriptStep[];
  readonly settings?: Partial<AgentSettings>;
  readonly contact?: { phone: string; name: string | null };
  readonly sleep?: Sleep;
  readonly clock?: FakeClock;
}

// Una respuesta del guion: llama a una herramienta con estos argumentos.
export const toolCall = (name: string, args: unknown): ScriptResponse => ({
  toolCalls: [{ name, arguments: typeof args === 'string' ? args : JSON.stringify(args) }],
});
// Un paso para la primera llamada de un mensaje de la clienta.
export const onUser = (response: ScriptResponse, times?: number): ScriptStep => ({
  response,
  ...(times === undefined ? {} : { times }),
});
// Un paso para la llamada que sigue al resultado de una herramienta.
export const onTool = (response: ScriptResponse, times?: number): ScriptStep => ({
  on: 'tool',
  response,
  ...(times === undefined ? {} : { times }),
});

// La corrida del agente con todo en memoria: el caso de uso, el modelo guionado, los fakes de las
// herramientas, el historial, el reloj y los repositorios, con una conversación ya sembrada.
export function makeAgentWorld(options: WorldOptions = {}) {
  const clock = options.clock ?? new FakeClock(new Date('2026-12-15T15:00:00Z'));
  const settings = { ...TEST_SETTINGS, ...options.settings };
  const history = new FakeConversationHistory();
  const [runs, texts] = [new InMemoryAgentRuns(), new InMemoryAgentTexts()];
  const catalog = new FixtureCatalogLookup();
  const orders = new FixtureOrderLookup(catalog);
  const model = new ScriptedLanguageModel({ steps: options.steps ?? [], sleep: options.sleep });
  const tools = new ToolRegistry(catalog, orders);
  const use = new RespondToMessageUseCase(model, runs, texts, history, tools, clock, settings);
  const conversationId = history.seed(options.contact ?? OWNER, []);

  // La clienta escribe `text`, el agente responde, y una respuesta enviada queda en el chat.
  async function say(text: string): Promise<{ decision: AgentDecision; inboundId: string }> {
    history.append(conversationId, { author: 'CUSTOMER', text });
    const inboundId = randomUUID();
    const decision = await use.execute({ conversationId, inboundMessageId: inboundId });
    if (decision.kind === 'REPLY') {
      history.append(conversationId, { author: 'AGENT', text: decision.body });
    }
    return { decision, inboundId };
  }

  return { ...{ use, say, model, runs, texts, history, clock, settings, conversationId } };
}
export type AgentWorld = ReturnType<typeof makeAgentWorld>;

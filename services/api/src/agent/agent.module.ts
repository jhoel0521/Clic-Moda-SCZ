import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';
import { AGENT_SETTINGS, type AgentSettings } from './application/ports/agent-settings.js';
import { CATALOG_LOOKUP } from './application/ports/catalog-lookup.port.js';
import { CONVERSATION_HISTORY } from './application/ports/conversation-history.port.js';
import { LANGUAGE_MODEL, type LanguageModelPort } from './application/ports/language-model.port.js';
import { ORDER_LOOKUP } from './application/ports/order-lookup.port.js';
import { ToolRegistry } from './application/tools/tool-registry.js';
import { GetAgentStatusUseCase } from './application/use-cases/get-agent-status.use-case.js';
import { ListAgentTextsUseCase } from './application/use-cases/list-agent-texts.use-case.js';
import { ResetAgentTextUseCase } from './application/use-cases/reset-agent-text.use-case.js';
import { SaveAgentTextUseCase } from './application/use-cases/save-agent-text.use-case.js';
import { RespondToMessageUseCase } from './application/use-cases/respond-to-message.use-case.js';
import { AGENT_RUNS } from './domain/agent-runs.repository.port.js';
import { AGENT_TEXTS } from './domain/agent-texts.repository.port.js';
import { agentModeOf } from './domain/agent-values.js';
import { CatalogLookupAdapter } from './infrastructure/catalog/catalog-lookup.adapter.js';
import { AgentConversationResponder } from './infrastructure/conversations/agent-conversation.responder.js';
import { SqlConversationHistory } from './infrastructure/conversations/sql-conversation-history.js';
import { AgentController } from './infrastructure/http/agent.controller.js';
import { DEFAULT_SCRIPT } from './infrastructure/model/default-script.js';
import { DeepSeekLanguageModel } from './infrastructure/model/deepseek-language-model.js';
import { OffLanguageModel } from './infrastructure/model/off-language-model.js';
import { ScriptedLanguageModel } from './infrastructure/model/scripted-language-model.js';
import { OrderLookupAdapter } from './infrastructure/orders/order-lookup.adapter.js';
import { TypeOrmAgentRuns } from './infrastructure/persistence/typeorm-agent-runs.js';
import { TypeOrmAgentTexts } from './infrastructure/persistence/typeorm-agent-texts.js';

type Config = ConfigService<Env, true>;

// Los valores del agente, desde las variables de entorno (D10). El modo sin valor sigue al canal.
function settingsFrom(config: Config): AgentSettings {
  const get = <K extends keyof Env>(key: K): Env[K] => config.get(key, { infer: true });
  return {
    ...{ model: get('AGENT_MODEL'), mode: agentModeOf(get('AGENT_MODE'), get('CHANNEL_ADAPTER')) },
    ...{
      modelTimeoutMs: get('AGENT_MODEL_TIMEOUT_MS'),
      responseBudgetMs: get('AGENT_RESPONSE_BUDGET_MS'),
    },
    ...{
      maxToolSteps: get('AGENT_MAX_TOOL_STEPS'),
      dailyMessagesPerChat: get('AGENT_DAILY_MESSAGES_PER_CHAT'),
    },
    ...{ modelCallsPerMinute: get('AGENT_MODEL_CALLS_PER_MINUTE') },
    ...{
      monthlyBudgetUsd: get('AGENT_MONTHLY_BUDGET_USD'),
      budgetAlertPercent: get('AGENT_BUDGET_ALERT_PERCENT'),
    },
    ...{
      priceInputPerM: get('DEEPSEEK_PRICE_INPUT_PER_M'),
      priceCachedPerM: get('DEEPSEEK_PRICE_CACHED_PER_M'),
    },
    priceOutputPerM: get('DEEPSEEK_PRICE_OUTPUT_PER_M'),
  };
}

// El modelo según `AGENT_MODEL` (D2): apagado, guionado o DeepSeek.
function modelFrom(config: Config): LanguageModelPort {
  const model = config.get('AGENT_MODEL', { infer: true });
  if (model === 'scripted') return new ScriptedLanguageModel({ steps: DEFAULT_SCRIPT });
  if (model === 'off') return new OffLanguageModel();
  return new DeepSeekLanguageModel({
    apiKey: config.get('DEEPSEEK_API_KEY', { infer: true }) ?? '',
    baseUrl: config.get('DEEPSEEK_BASE_URL', { infer: true }),
    model: config.get('DEEPSEEK_MODEL', { infer: true }),
  });
}

// Raíz de composición del agente de ventas (contexto `agent`). Exporta el que responde, que
// `ConversationsModule.forRoot` enchufa en el token del chat, y los textos del negocio para el panel.
@Module({
  imports: [OrdersModule, CatalogModule, ClockModule],
  controllers: [AgentController],
  providers: [
    { provide: AGENT_SETTINGS, inject: [ConfigService], useFactory: settingsFrom },
    { provide: LANGUAGE_MODEL, inject: [ConfigService], useFactory: modelFrom },
    { provide: AGENT_RUNS, useClass: TypeOrmAgentRuns },
    { provide: AGENT_TEXTS, useClass: TypeOrmAgentTexts },
    { provide: CONVERSATION_HISTORY, useClass: SqlConversationHistory },
    { provide: CATALOG_LOOKUP, useClass: CatalogLookupAdapter },
    { provide: ORDER_LOOKUP, useClass: OrderLookupAdapter },
    {
      provide: ToolRegistry,
      inject: [CATALOG_LOOKUP, ORDER_LOOKUP],
      useFactory: (...lookups: ConstructorParameters<typeof ToolRegistry>) =>
        new ToolRegistry(...lookups),
    },
    ...[RespondToMessageUseCase, GetAgentStatusUseCase, ListAgentTextsUseCase],
    ...[SaveAgentTextUseCase, ResetAgentTextUseCase],
    AgentConversationResponder,
  ],
  exports: [AgentConversationResponder, AGENT_TEXTS],
})
export class AgentModule {}

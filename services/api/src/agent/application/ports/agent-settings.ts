import type { AgentMode, AgentModelName } from '../../domain/agent-values.js';

// Los valores de configuración del agente que la aplicación usa (D10). Los arma `agent.module.ts` desde
// las variables de entorno; la aplicación no lee el entorno.
export interface AgentSettings {
  readonly model: AgentModelName;
  readonly mode: AgentMode;
  readonly modelTimeoutMs: number;
  readonly responseBudgetMs: number;
  readonly maxToolSteps: number;
  readonly dailyMessagesPerChat: number;
  readonly modelCallsPerMinute: number;
  readonly monthlyBudgetUsd: number;
  readonly budgetAlertPercent: number;
  // Dólares por millón de tokens.
  readonly priceInputPerM: number;
  readonly priceCachedPerM: number;
  readonly priceOutputPerM: number;
}

export const AGENT_SETTINGS = Symbol('AgentSettings');

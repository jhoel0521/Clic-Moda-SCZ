import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import { AGENT_RUNS, type AgentRunsRepository } from '../../domain/agent-runs.repository.port.js';
import type { AgentMode, AgentModelName } from '../../domain/agent-values.js';
import { AGENT_SETTINGS, type AgentSettings } from '../ports/agent-settings.js';

// Lo que el panel muestra del agente (D7): el modelo, el modo y el gasto del mes.
export interface AgentStatusResult {
  readonly model: AgentModelName;
  readonly mode: AgentMode;
  readonly monthSpentUsd: number;
  readonly monthBudgetUsd: number;
  // El gasto llegó al porcentaje de alerta.
  readonly alert: boolean;
  // El gasto llegó al tope: toda corrida pasa a una persona sin llamar al modelo.
  readonly cut: boolean;
}

const MICRO = 1_000_000;

@Injectable()
export class GetAgentStatusUseCase {
  constructor(
    @Inject(AGENT_RUNS) private readonly runs: AgentRunsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(AGENT_SETTINGS) private readonly settings: AgentSettings
  ) {}

  async execute(): Promise<AgentStatusResult> {
    const { model, mode, monthlyBudgetUsd, budgetAlertPercent } = this.settings;
    const spentUsd = (await this.runs.monthSpentMicroUsd(this.clock.now())) / MICRO;
    return {
      ...{ model, mode, monthSpentUsd: spentUsd, monthBudgetUsd: monthlyBudgetUsd },
      alert: spentUsd >= (monthlyBudgetUsd * budgetAlertPercent) / 100,
      cut: spentUsd >= monthlyBudgetUsd,
    };
  }
}

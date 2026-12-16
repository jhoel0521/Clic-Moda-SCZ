import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import {
  AGENT_RUNS,
  type AgentRun,
  type AgentRunsRepository,
} from '../../domain/agent-runs.repository.port.js';
import {
  AGENT_TEXTS,
  type AgentTextsRepository,
} from '../../domain/agent-texts.repository.port.js';
import type { AgentOutcome, Finding } from '../../domain/agent-values.js';
import { ASSISTANT_NOTICE } from '../../domain/agent-texts.js';
import { asksForPerson } from '../../domain/asks-for-person.js';
import { startOfLaPazMonth } from '../../domain/la-paz-day.js';
import { ledgerFrom } from '../../domain/validator/fact-ledger.js';
import { validateReply } from '../../domain/validator/validate-reply.js';
import { AGENT_SETTINGS, type AgentSettings } from '../ports/agent-settings.js';
import {
  CONVERSATION_HISTORY,
  type ConversationHistory,
  type ConversationHistoryPort,
} from '../ports/conversation-history.port.js';
import { LANGUAGE_MODEL, type LanguageModelPort } from '../ports/language-model.port.js';
import { lastCustomerText, toModelMessages } from '../prompt/history-messages.js';
import { buildSystemPrompt } from '../prompt/system-prompt.js';
import { ToolRegistry } from '../tools/tool-registry.js';
import type { AgentDecision, RespondInput } from './agent-decision.js';
import { RunLoop, type LoopResult } from './run-loop.js';

const MICRO = 1_000_000;

// Lo que queda de una corrida al cerrarla.
interface Closing {
  readonly outcome: AgentOutcome;
  readonly reason?: string;
  readonly draft?: string;
  readonly findings?: readonly Finding[];
  readonly loop?: LoopResult;
}

// Una corrida del agente por mensaje de la clienta (D3). Cada cierre sale por `close`: el texto se guarda y
// la decisión se devuelve; nada sale sin pasar por el validador y toda salida bloqueada termina en una persona.
@Injectable()
export class RespondToMessageUseCase {
  private readonly logger = new Logger(RespondToMessageUseCase.name);
  private warnedMonth: number | null = null;

  constructor(
    @Inject(LANGUAGE_MODEL) private readonly model: LanguageModelPort,
    @Inject(AGENT_RUNS) private readonly runs: AgentRunsRepository,
    @Inject(AGENT_TEXTS) private readonly texts: AgentTextsRepository,
    @Inject(CONVERSATION_HISTORY) private readonly history: ConversationHistoryPort,
    private readonly tools: ToolRegistry,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(AGENT_SETTINGS) private readonly settings: AgentSettings
  ) {}

  async execute(input: RespondInput): Promise<AgentDecision> {
    const existing = await this.runs.findRun(input.inboundMessageId);
    if (existing) return decisionOf(existing);
    const history = await this.history.read(input.conversationId);
    if (!history) return { kind: 'HANDOFF', reason: 'MODEL_FAILED' };
    const run = this.newRun(input);
    const early = await this.beforeModel(run, history);
    if (early) return early;
    await this.runs.saveRun({ ...run, outcome: 'HANDOFF', handoffReason: 'PROCESSING_FAILED' });
    return this.answer(run, history);
  }

  private newRun(input: RespondInput): AgentRun {
    return {
      ...{ id: randomUUID(), conversationId: input.conversationId },
      ...{ inboundMessageId: input.inboundMessageId, outcome: 'HANDOFF', handoffReason: null },
      ...{ toolSteps: 0, modelCalls: 0, latencyMs: 0, draft: null, findings: null },
      createdAt: this.clock.now(),
    };
  }

  // Los motivos de derivar sin llamar al modelo, en este orden (D3, paso 1).
  private async beforeModel(
    run: AgentRun,
    history: ConversationHistory
  ): Promise<AgentDecision | null> {
    const { settings } = this;
    const now = this.clock.now();
    let reason: string | null = null;
    if (settings.model === 'off') reason = 'MODEL_OFF';
    else if (await this.capReached(now)) reason = 'SPEND_CAP';
    else if (
      (await this.runs.runsToday(run.conversationId, now)) >= settings.dailyMessagesPerChat
    ) {
      reason = 'DAILY_LIMIT';
    } else if (asksForPerson(lastCustomerText(history))) reason = 'ASKED_FOR_PERSON';
    return reason ? this.close(run, { outcome: 'HANDOFF', reason }) : null;
  }

  private async capReached(now: Date): Promise<boolean> {
    const spent = await this.runs.monthSpentMicroUsd(now);
    return spent >= this.settings.monthlyBudgetUsd * MICRO;
  }

  // Prompt, bucle, validador, aviso y modo (D3, pasos 2 a 6).
  private async answer(run: AgentRun, history: ConversationHistory): Promise<AgentDecision> {
    const texts = await this.texts.all();
    const loop = await new RunLoop({ ...this.loopDeps() }).run({
      ...{ runId: run.id, system: buildSystemPrompt(texts, this.clock.now()) },
      ...{ messages: toModelMessages(history) },
      context: {
        ...{ conversationId: run.conversationId, inboundMessageId: run.inboundMessageId },
        ...{ phone: history.contact.phone, name: history.contact.name },
      },
    });
    if (loop.end.kind === 'handoff') {
      return this.close(run, { outcome: 'HANDOFF', reason: loop.end.reason, loop });
    }
    return this.validated(
      run,
      history,
      loop,
      loop.end.text,
      texts.map((text) => text.body)
    );
  }

  private loopDeps() {
    const { model, runs, tools, clock, settings } = this;
    return { model, runs, tools, clock, settings };
  }

  private async validated(
    run: AgentRun,
    history: ConversationHistory,
    loop: LoopResult,
    text: string,
    businessTexts: readonly string[]
  ): Promise<AgentDecision> {
    const stored = await this.runs.toolResults(run.conversationId);
    const conversationResults = stored.map(({ name, result }) => ({ name, result }));
    const verdict = validateReply(
      text,
      ledgerFrom({ runResults: loop.runResults, conversationResults, businessTexts })
    );
    if (!verdict.ok) {
      const blocked = { outcome: 'HANDOFF', reason: 'VALIDATOR_BLOCKED', draft: text } as const;
      return this.close(run, { ...blocked, findings: verdict.findings, loop });
    }
    const body = history.hasAgentMessage ? text : `${ASSISTANT_NOTICE}\n\n${text}`;
    const outcome = this.settings.mode === 'autonomous' ? 'REPLY' : 'DRAFT';
    return this.close(run, { outcome, draft: body, loop });
  }

  private async close(run: AgentRun, closing: Closing): Promise<AgentDecision> {
    const now = this.clock.now();
    const { loop } = closing;
    await this.runs.saveRun({
      ...run,
      ...{ outcome: closing.outcome, handoffReason: closing.reason ?? null },
      ...{ toolSteps: loop?.toolSteps ?? 0, modelCalls: loop?.modelCalls ?? 0 },
      ...{ latencyMs: now.getTime() - run.createdAt.getTime() },
      ...{ draft: closing.draft ?? null, findings: closing.findings ?? null },
    });
    await this.warnAtAlert(now);
    if (closing.outcome === 'HANDOFF')
      return { kind: 'HANDOFF', reason: closing.reason ?? 'RESPONDER' };
    return { kind: closing.outcome, body: closing.draft ?? '' };
  }

  // Al llegar al porcentaje de alerta, una advertencia por mes (D7).
  private async warnAtAlert(now: Date): Promise<void> {
    const month = startOfLaPazMonth(now).getTime();
    if (this.warnedMonth === month || this.settings.model === 'off') return;
    const spent = await this.runs.monthSpentMicroUsd(now);
    const limit = (this.settings.monthlyBudgetUsd * this.settings.budgetAlertPercent) / 100;
    if (spent < limit * MICRO) return;
    this.warnedMonth = month;
    this.logger.warn(
      `El gasto del agente llegó al ${String(this.settings.budgetAlertPercent)} % del tope del mes`
    );
  }
}

// La decisión que ya se tomó para un mensaje (reproceso): no llama al modelo.
function decisionOf(run: AgentRun): AgentDecision {
  if (run.outcome === 'HANDOFF')
    return { kind: 'HANDOFF', reason: run.handoffReason ?? 'RESPONDER' };
  return { kind: run.outcome, body: run.draft ?? '' };
}

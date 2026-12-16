import { randomUUID } from 'node:crypto';
import type {
  AgentRun,
  AgentRunsRepository,
  ModelCallRecord,
  ToolCallRecord,
} from '../domain/agent-runs.repository.port.js';

// El contrato necesita sembrar la conversación a la que se atan las corridas (en Postgres es una fila).
export interface AgentRunsHarness {
  readonly runs: AgentRunsRepository;
  newConversation(): Promise<string>;
}
export type AgentRunsFactory = () => Promise<AgentRunsHarness>;

const NOW = new Date('2026-12-15T15:00:00Z');
// 00:00 de La Paz del 15 de diciembre.
const MIDNIGHT = new Date('2026-12-15T04:00:00Z');
const minus = (date: Date, ms: number): Date => new Date(date.getTime() - ms);

export const makeRun = (
  conversationId: string,
  at: Date,
  extra: Partial<AgentRun> = {}
): AgentRun => ({
  ...{ id: randomUUID(), conversationId, inboundMessageId: randomUUID(), outcome: 'REPLY' },
  ...{ handoffReason: null, toolSteps: 0, modelCalls: 0, latencyMs: 0, draft: null },
  ...{ findings: null, createdAt: at, ...extra },
});

const modelCall = (runId: string, at: Date, cost = 0): ModelCallRecord => ({
  ...{ id: randomUUID(), runId, request: { messages: [] }, response: { text: 'hola' } },
  ...{ inputTokens: 10, cachedTokens: 0, outputTokens: 5, costMicroUsd: cost, latencyMs: 20 },
  ...{ error: null, createdAt: at },
});

const toolCall = (run: AgentRun, name: string, valid: boolean, at: Date): ToolCallRecord => ({
  ...{ id: randomUUID(), runId: run.id, conversationId: run.conversationId, name },
  ...{ arguments: { query: 'bota' }, valid, result: valid ? { items: [] } : null, createdAt: at },
});

function runCases(make: AgentRunsFactory): void {
  it('guarda una corrida y la encuentra por el mensaje de la clienta', async () => {
    const { runs, newConversation } = await make();
    const run = makeRun(await newConversation(), NOW, { draft: 'Hola', toolSteps: 2 });

    await runs.saveRun(run);

    expect(await runs.findRun(run.inboundMessageId)).toEqual(run);
    expect(await runs.findRun(randomUUID())).toBeNull();
  });

  it('guardar otra vez la misma corrida la actualiza', async () => {
    const { runs, newConversation } = await make();
    const run = makeRun(await newConversation(), NOW, { outcome: 'HANDOFF' });
    await runs.saveRun(run);

    const done = { ...run, outcome: 'DRAFT' as const, draft: 'Borrador', findings: [] };
    await runs.saveRun(done);

    expect(await runs.findRun(run.inboundMessageId)).toEqual(done);
  });

  it('guarda los hallazgos del validador', async () => {
    const { runs, newConversation } = await make();
    const findings = [{ code: 'PRICE' as const, text: 'cuesta bs 320' }];
    const run = makeRun(await newConversation(), NOW, { outcome: 'HANDOFF', findings });

    await runs.saveRun(run);

    expect((await runs.findRun(run.inboundMessageId))?.findings).toEqual(findings);
  });
}

function toolResultCases(make: AgentRunsFactory): void {
  // Solo las llamadas válidas de esa conversación, cada una con su corrida.
  it('toolResults devuelve solo las llamadas válidas del chat, con su runId', async () => {
    const { runs, newConversation } = await make();
    const [mine, other] = [await newConversation(), await newConversation()];
    const first = makeRun(mine, minus(NOW, 5000));
    const second = makeRun(other, NOW);
    for (const run of [first, second]) await runs.saveRun(run);
    await runs.recordToolCall(toolCall(first, 'search_models', true, minus(NOW, 4000)));
    await runs.recordToolCall(toolCall(first, 'find_order', false, minus(NOW, 3000)));
    await runs.recordToolCall(toolCall(second, 'check_availability', true, minus(NOW, 2000)));

    const results = await runs.toolResults(mine);

    expect(results).toEqual([{ runId: first.id, name: 'search_models', result: { items: [] } }]);
  });
}

function limitCases(make: AgentRunsFactory): void {
  it('runsToday cuenta desde las 00:00 de La Paz y no las de antes', async () => {
    const { runs, newConversation } = await make();
    const chat = await newConversation();
    const dates = [minus(MIDNIGHT, 1000), MIDNIGHT, NOW];
    for (const at of dates) await runs.saveRun(makeRun(chat, at));
    await runs.saveRun(makeRun(await newConversation(), NOW));

    expect(await runs.runsToday(chat, NOW)).toBe(2);
  });

  it('modelCallsSince cuenta las llamadas desde el instante, de todos los chats', async () => {
    const { runs, newConversation } = await make();
    const run = makeRun(await newConversation(), NOW);
    await runs.saveRun(run);
    await runs.recordModelCall(modelCall(run.id, minus(NOW, 61_000)));
    await runs.recordModelCall(modelCall(run.id, minus(NOW, 59_000)));
    await runs.recordModelCall(modelCall(run.id, NOW));

    expect(await runs.modelCallsSince(minus(NOW, 60_000))).toBe(2);
  });
}

function spendCases(make: AgentRunsFactory): void {
  it('monthSpentMicroUsd suma solo el mes en curso de La Paz', async () => {
    const { runs, newConversation } = await make();
    const run = makeRun(await newConversation(), NOW);
    await runs.saveRun(run);
    const monthStart = new Date('2026-12-01T04:00:00Z');
    await runs.recordModelCall(modelCall(run.id, minus(monthStart, 1000), 5_000_000));
    await runs.recordModelCall(modelCall(run.id, monthStart, 1_500_000));
    await runs.recordModelCall(modelCall(run.id, NOW, 2_500_000));

    expect(await runs.monthSpentMicroUsd(NOW)).toBe(4_000_000);
  });

  it('sin llamadas el gasto es cero', async () => {
    expect(await (await make()).runs.monthSpentMicroUsd(NOW)).toBe(0);
  });
}

export function agentRunsContract(label: string, make: AgentRunsFactory): void {
  describe(`AgentRunsRepository (${label}): corridas`, () => runCases(make));
  describe(`AgentRunsRepository (${label}): resultados`, () => toolResultCases(make));
  describe(`AgentRunsRepository (${label}): límites`, () => limitCases(make));
  describe(`AgentRunsRepository (${label}): gasto`, () => spendCases(make));
}

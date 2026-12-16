import { BUSINESS_TEXT_KEYS } from '../../domain/agent-values.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { makeRun } from '../../testing/agent-runs.contract.js';
import { InMemoryAgentRuns } from '../../testing/in-memory-agent-runs.js';
import { InMemoryAgentTexts } from '../../testing/in-memory-agent-texts.js';
import { TEST_SETTINGS } from '../../testing/agent-world.js';
import type { AgentSettings } from '../ports/agent-settings.js';
import { GetAgentStatusUseCase } from './get-agent-status.use-case.js';
import { ListAgentTextsUseCase } from './list-agent-texts.use-case.js';

const NOW = new Date('2026-12-15T15:00:00Z');

async function statusWith(spentMicro: number, settings: Partial<AgentSettings> = {}) {
  const runs = new InMemoryAgentRuns();
  const run = makeRun('c1', NOW);
  await runs.saveRun(run);
  await runs.recordModelCall({
    ...{ id: 'm1', runId: run.id, request: null, response: null, error: null, createdAt: NOW },
    ...{ inputTokens: 0, cachedTokens: 0, outputTokens: 0, latencyMs: 0, costMicroUsd: spentMicro },
  });
  const status = new GetAgentStatusUseCase(runs, new FakeClock(NOW), {
    ...TEST_SETTINGS,
    ...settings,
  });
  return status.execute();
}

function statusCases(): void {
  // SA «Alert at 80 percent»
  it('al 80 % del tope avisa, sin cortar', async () => {
    expect(await statusWith(8_000_000)).toMatchObject({
      alert: true,
      cut: false,
      monthSpentUsd: 8,
    });
  });

  it('por debajo del 80 % no avisa y al tope corta', async () => {
    expect(await statusWith(7_900_000)).toMatchObject({ alert: false, cut: false });
    expect(await statusWith(10_000_000)).toMatchObject({ alert: true, cut: true });
  });

  it('da el modelo, el modo y el tope del mes', async () => {
    const status = await statusWith(0, {
      model: 'deepseek',
      mode: 'copilot',
      monthlyBudgetUsd: 25,
    });

    expect(status).toEqual({
      ...{ model: 'deepseek', mode: 'copilot', monthSpentUsd: 0 },
      ...{ monthBudgetUsd: 25, alert: false, cut: false },
    });
  });
}

function textsCases(): void {
  // BT «Before the partners deliver theirs»
  it('sin textos guardados da los seis genéricos, en orden y sin un dígito', async () => {
    const texts = await new ListAgentTextsUseCase(new InMemoryAgentTexts()).execute();

    expect(texts.map((text) => text.key)).toEqual([...BUSINESS_TEXT_KEYS]);
    expect(texts.every((text) => text.isDefault)).toBe(true);
    for (const text of texts) expect(text.body).not.toMatch(/\d/);
  });

  it('un texto guardado sale con su fecha y deja de ser genérico', async () => {
    const repository = new InMemoryAgentTexts();
    await repository.save('PAGOS', 'Pagas por QR', null, NOW);

    const pagos = (await new ListAgentTextsUseCase(repository).execute()).find(
      (t) => t.key === 'PAGOS'
    );

    expect(pagos).toMatchObject({ body: 'Pagas por QR', isDefault: false, updatedAt: NOW });
  });
}

describe('GetAgentStatusUseCase', statusCases);
describe('ListAgentTextsUseCase', textsCases);

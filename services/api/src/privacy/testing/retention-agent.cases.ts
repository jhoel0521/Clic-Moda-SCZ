import { randomUUID } from 'node:crypto';
import { CUTOFFS, daysAgo, type RetentionFactory } from './retention-contract-types.js';

export function agentSeedAndReadCases(make: RetentionFactory): void {
  it('sembrar una llamada y leerla la devuelve con cuerpo y con su costo', async () => {
    const { seed, read } = await make();
    const id = await seed.agentCall({ createdAt: daysAgo(10), costMicroUsd: 99 });

    expect(await read.agentCall(id)).toEqual({ hasBody: true, costMicroUsd: 99 });
    expect(await read.agentCall(randomUUID())).toBeNull();
  });
}

// sales-agent D14: los cuerpos de las llamadas al modelo se vacían a los 90 días y el costo queda.
function agentCasesPart1(make: RetentionFactory): void {
  // DR «Old call body»
  it('una llamada de 91 días pierde cuerpo y respuesta, conserva el costo y se cuenta', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.agentCall({ createdAt: daysAgo(91), costMicroUsd: 1234 });

    const cleared = await repo.clearAgentLogs(CUTOFFS);

    expect(cleared).toBe(1);
    expect(await read.agentCall(id)).toEqual({ hasBody: false, costMicroUsd: 1234 });
  });
}

function agentCasesPart2(make: RetentionFactory): void {
  // DR «Recent call body»
  it('una llamada de 89 días conserva su cuerpo y no se cuenta', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.agentCall({ createdAt: daysAgo(89), costMicroUsd: 50 });

    expect(await repo.countAgentLogs(CUTOFFS)).toBe(0);
    expect(await repo.clearAgentLogs(CUTOFFS)).toBe(0);
    expect(await read.agentCall(id)).toEqual({ hasBody: true, costMicroUsd: 50 });
  });
}

function agentCasesPart3(make: RetentionFactory): void {
  it('una llamada ya vaciada no se cuenta otra vez, y contar no vacía nada', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.agentCall({ createdAt: daysAgo(120), costMicroUsd: 7 });

    expect(await repo.countAgentLogs(CUTOFFS)).toBe(1);
    expect((await read.agentCall(id))?.hasBody).toBe(true);
    expect(await repo.clearAgentLogs(CUTOFFS)).toBe(1);

    expect(await repo.countAgentLogs(CUTOFFS)).toBe(0);
    expect(await repo.clearAgentLogs(CUTOFFS)).toBe(0);
  });
}

function agentCasesPart4(make: RetentionFactory): void {
  it('120 llamadas viejas se vacían en lotes y la suma del costo no cambia', async () => {
    const { repo, seed, read } = await make();
    const ids: string[] = [];
    for (let i = 0; i < 120; i++) {
      ids.push(await seed.agentCall({ createdAt: daysAgo(100), costMicroUsd: 10 }));
    }

    expect(await repo.clearAgentLogs(CUTOFFS)).toBe(120);

    const calls = await Promise.all(ids.map((id) => read.agentCall(id)));
    expect(calls.every((call) => call?.hasBody === false)).toBe(true);
    expect(calls.reduce((sum, call) => sum + (call?.costMicroUsd ?? 0), 0)).toBe(1200);
  });
}

export function agentCases(make: RetentionFactory): void {
  agentCasesPart1(make);
  agentCasesPart2(make);
  agentCasesPart3(make);
  agentCasesPart4(make);
}

import type { RetentionRun } from '../../domain/retention-report.js';
import { runCommand } from './retention-command.js';

function runOf(mode: RetentionRun['mode']): RetentionRun {
  return {
    ...{ startedAt: new Date(), finishedAt: new Date(), mode, trigger: 'CLI' },
    ...{ neverPaidDays: 90, idleAccountDays: 365, ordersDeleted: 3, customersDeleted: 2 },
    ...{ accountsDeleted: 1, ordersHeldByCase: 1, ordersHeldByStock: 0 },
    ...{ conversationsDeleted: 4, conversationsHeldByCase: 1, agentLogsCleared: 9 },
  };
}

function build(mode: RetentionRun['mode']) {
  const execute = vi.fn(async () => runOf(mode));
  const lines: string[] = [];
  return { execute, lines, print: (line: string) => lines.push(line) };
}

function commandCasesPart1(): void {
  // DR «Command without flags»
  it('sin opciones pide SIMULATE e imprime «simulación» y los siete conteos', async () => {
    const { execute, lines, print } = build('SIMULATE');

    await runCommand([], { execute }, print);

    expect(execute).toHaveBeenCalledWith({ mode: 'SIMULATE', trigger: 'CLI' });
    expect(lines).toEqual([
      'Borrado por plazo (simulación): pedidos 3, clientas 2, cuentas 1, retenidos por un caso abierto 1, retenidos por stock 0, chats 4, chats retenidos por un caso abierto 1, registros del agente vaciados 9',
    ]);
  });
}

function commandCasesPart2(): void {
  // DR «Command with the apply flag»: no mira RETENTION_PURGE (el caso de uso lo recibe ya decidido)
  it('con --aplicar pide APPLY e imprime «real»', async () => {
    const { execute, lines, print } = build('APPLY');

    await runCommand(['--aplicar'], { execute }, print);

    expect(execute).toHaveBeenCalledWith({ mode: 'APPLY', trigger: 'CLI' });
    expect(lines[0]).toContain('Borrado por plazo (real): pedidos 3');
  });
}

function commandCasesPart3(): void {
  it.each([['--borrar'], ['--aplicar', 'si'], ['aplicar']])(
    '%s lanza el texto de uso',
    async (...argv) => {
      const { execute, print } = build('SIMULATE');

      await expect(runCommand(argv, { execute }, print)).rejects.toThrow(
        'Uso: retention [--aplicar]'
      );
      expect(execute).not.toHaveBeenCalled();
    }
  );
}

function commandCases(): void {
  commandCasesPart1();
  commandCasesPart2();
  commandCasesPart3();
}

describe('runCommand de retention', commandCases);
